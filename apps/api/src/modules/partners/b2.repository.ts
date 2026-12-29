import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { EmailOutboxModel } from '../identity/models';
import { KycDocumentModel, PartnerModel, PartnerUserModel } from './models';
import { NotificationModel } from '../notifications/notification.models';
import { DEFAULT_PARTNER_SEATS, kycReminderBucket, seatLimit } from './b2.rules';
import mongoose, { Schema } from 'mongoose';

export interface PartnerPolicyRecord {
  partnerId: Types.ObjectId;
  seatLimit: number;
  createdAt: Date;
  updatedAt: Date;
}
const policySchema = new Schema<PartnerPolicyRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, unique: true },
    seatLimit: { type: Number, required: true, min: 1, max: 1000, default: DEFAULT_PARTNER_SEATS },
  },
  { collection: 'partner_policies', timestamps: true },
);
const PartnerPolicyModel =
  (mongoose.models.PartnerPolicy as mongoose.Model<PartnerPolicyRecord> | undefined) ??
  mongoose.model<PartnerPolicyRecord>('PartnerPolicy', policySchema);

@Injectable()
export class B2Repository {
  private requireAdmin(actor: Actor, permission: string): void {
    if (actor.kind !== 'admin' || !actor.permissions.has(permission))
      throw new ForbiddenException('Administrator permission is required.');
  }

  async seats(actor: Actor, partnerId: string) {
    this.requireAdmin(actor, Permission.partnersRead);
    const policy = await PartnerPolicyModel.findOne({ partnerId }).lean();
    const partner = await PartnerModel.findOne(scopeToActor(actor, { _id: partnerId }, '_id'))
      .select('email')
      .lean();
    if (!partner) throw new ForbiddenException('Partner not found.');
    const [active, pending] = await Promise.all([
      PartnerUserModel.countDocuments(
        scopeToActor(actor, { partnerId, status: 'active' }, 'partnerId'),
      ),
      EmailOutboxModel.countDocuments({
        to: partner.email,
        template: 'partner_welcome',
        status: 'pending',
      }),
    ]);
    return {
      partnerId,
      limit: policy?.seatLimit ?? DEFAULT_PARTNER_SEATS,
      activeUsers: active,
      pendingInvites: pending,
      used: active + pending,
    };
  }

  async setSeats(actor: Actor, partnerId: string, limitInput: unknown) {
    this.requireAdmin(actor, Permission.partnersManage);
    const limit = seatLimit(limitInput);
    const partner = await PartnerModel.exists(scopeToActor(actor, { _id: partnerId }, '_id'));
    if (!partner) throw new ForbiddenException('Partner not found.');
    return PartnerPolicyModel.findOneAndUpdate(
      { partnerId },
      { $set: { seatLimit: limit } },
      { upsert: true, new: true },
    ).lean();
  }

  async issueKycReminders(actor: Actor, now = new Date()) {
    this.requireAdmin(actor, Permission.partnersManage);
    const documents = await KycDocumentModel.find(
      scopeToActor(actor, { ownerType: 'partner', expiresAt: { $exists: true } }, 'ownerId'),
    )
      .select('ownerId docType expiresAt')
      .lean();
    let created = 0;
    for (const document of documents) {
      const bucket = document.expiresAt
        ? kycReminderBucket(new Date(document.expiresAt), now)
        : null;
      if (!bucket) continue;
      const partner = await PartnerModel.findOne(
        scopeToActor(actor, { _id: document.ownerId }, '_id'),
      )
        .select('email businessName')
        .lean();
      if (!partner) continue;
      const key = `kyc:${String(document._id)}:${bucket}`;
      const notice = await NotificationModel.updateOne(
        { partnerId: document.ownerId, type: 'system', 'metadata.reminderKey': key },
        {
          $setOnInsert: {
            partnerId: document.ownerId,
            type: 'system',
            title: 'KYC document reminder',
            body: `${document.docType} expires ${bucket === 'expiry' ? 'today' : `in ${bucket === '30d' ? '30 days' : '7 days'}`}.`,
            metadata: { reminderKey: key },
            createdAt: new Date(),
          },
        },
        { upsert: true },
      );
      if (notice.upsertedCount) {
        await EmailOutboxModel.updateOne(
          { to: partner.email, template: 'kyc_expiry_reminder', 'variables.reminderKey': key },
          {
            $setOnInsert: {
              to: partner.email,
              template: 'kyc_expiry_reminder',
              variables: { reminderKey: key, partnerName: partner.businessName, bucket },
              status: 'pending',
              attempts: 0,
              nextAttemptAt: new Date(),
            },
          },
          { upsert: true },
        );
        created += 1;
      }
    }
    return { created };
  }
}
