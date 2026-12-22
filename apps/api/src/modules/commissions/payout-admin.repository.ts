import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { AuditModel, EmailOutboxModel } from '../identity/models';
import {
  PayoutBatchEntryModel,
  PayoutBatchModel,
  PayoutRequestModel,
  PayoutSettingsModel,
} from './payout.models';

@Injectable()
export class PayoutAdminRepository {
  private require(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsManage))
      throw new ForbiddenException('Payout management permission is required.');
  }
  settings() {
    return PayoutSettingsModel.findOne().where('approved').equals(true).lean();
  }
  async pending(actor: Actor) {
    this.require(actor);
    return PayoutRequestModel.find(scopeToActor(actor, { status: 'pending' }, 'partnerId') as never)
      .select('_id partnerId amountPaise createdAt')
      .sort({ createdAt: 1, _id: 1 })
      .limit(500)
      .lean();
  }
  async requests(actor: Actor, ids: Types.ObjectId[], session: ClientSession) {
    this.require(actor);
    return PayoutRequestModel.find(
      scopeToActor(actor, { _id: { $in: ids }, status: 'pending' }, 'partnerId') as never,
    )
      .session(session)
      .lean();
  }
  async createBatch(actor: Actor, input: Record<string, unknown>, session: ClientSession) {
    this.require(actor);
    const [batch] = await PayoutBatchModel.create([input], { session });
    if (!batch) throw new Error('Payout batch was not persisted.');
    return batch.toObject();
  }
  async createEntries(
    actor: Actor,
    entries: Array<Record<string, unknown>>,
    session: ClientSession,
  ) {
    this.require(actor);
    return PayoutBatchEntryModel.create(entries, { session });
  }
  async markBatched(
    actor: Actor,
    ids: Types.ObjectId[],
    batchId: Types.ObjectId,
    session: ClientSession,
  ) {
    this.require(actor);
    const result = await PayoutRequestModel.updateMany(
      scopeToActor(actor, { _id: { $in: ids }, status: 'pending' }, 'partnerId') as never,
      { $set: { status: 'batched', batchId } },
      { session },
    );
    if (result.modifiedCount !== ids.length)
      throw new Error('Payout requests changed during batch creation.');
  }
  async findBatch(actor: Actor, id: Types.ObjectId, session?: ClientSession) {
    this.require(actor);
    const query = PayoutBatchModel.findOne({ _id: id } as never);
    if (session) query.session(session);
    const batch = await query.lean();
    if (!batch) throw new NotFoundException('Payout batch not found.');
    return batch;
  }
  async entries(actor: Actor, batchId: Types.ObjectId, session?: ClientSession) {
    this.require(actor);
    const query = PayoutBatchEntryModel.find({ batchId } as never);
    if (session) query.session(session);
    return query.sort({ _id: 1 }).lean();
  }
  async markPaid(actor: Actor, id: Types.ObjectId, reference: string, session: ClientSession) {
    this.require(actor);
    const batch = await PayoutBatchModel.findOne({
      _id: id,
      status: { $in: ['draft', 'exported'] },
    } as never).session(session);
    if (!batch) return null;
    batch.status = 'paid';
    batch.bankReference = reference;
    batch.paidAt = new Date();
    await batch.save({ session });
    return batch.toObject();
  }
  async markRequestsPaid(actor: Actor, ids: Types.ObjectId[], session: ClientSession) {
    this.require(actor);
    await PayoutRequestModel.updateMany(
      { _id: { $in: ids }, status: 'batched' } as never,
      { $set: { status: 'paid' } },
      { session },
    );
  }
  async audit(
    actor: Actor,
    action: string,
    entityId: string,
    after: unknown,
    session: ClientSession,
  ) {
    this.require(actor);
    await AuditModel.create(
      [
        {
          actorUserId: new Types.ObjectId(actor.userId),
          action,
          entity: 'payout_batch',
          entityId,
          after: after as Record<string, unknown>,
          createdAt: new Date(),
        },
      ],
      { session },
    );
  }
  async notify(
    actor: Actor,
    template: string,
    variables: Record<string, string>,
    session: ClientSession,
  ) {
    this.require(actor);
    await EmailOutboxModel.create(
      [
        {
          to: 'finance-notifications@local.invalid',
          template,
          variables,
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      ],
      { session },
    );
  }
}
