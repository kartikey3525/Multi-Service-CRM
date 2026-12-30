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
  PayoutTdsLockModel,
} from './payout.models';
import { CommissionEntryModel } from './commission.models';

@Injectable()
export class PayoutAdminRepository {
  private require(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsManage))
      throw new ForbiddenException('Payout management permission is required.');
  }
  settings() {
    return PayoutSettingsModel.findOne().where('approved').equals(true).lean();
  }
  private requireSettings(actor: Actor, permission: string = Permission.settingsRead) {
    const allowed =
      permission === Permission.settingsRead
        ? actor.permissions.has(Permission.settingsRead) ||
          actor.permissions.has(Permission.settingsManage)
        : actor.permissions.has(permission);
    if (actor.kind !== 'admin' || !allowed)
      throw new ForbiddenException('Settings permission is required.');
  }
  async readSettings(actor: Actor) {
    this.requireSettings(actor);
    return PayoutSettingsModel.findOne().lean();
  }
  async upsertSettings(
    actor: Actor,
    input: {
      minimumPayoutPaise: number;
      tdsRateBps: number;
      tdsThresholdPaise: number;
      approved: boolean;
    },
    session: ClientSession,
  ) {
    this.requireSettings(actor, Permission.settingsManage);
    const current = await PayoutSettingsModel.findOne().session(session);
    if (current) {
      current.minimumPayoutPaise = input.minimumPayoutPaise;
      current.tdsRateBps = input.tdsRateBps;
      current.tdsThresholdPaise = input.tdsThresholdPaise;
      current.approved = input.approved;
      await current.save({ session });
      return current.toObject();
    }
    const [created] = await PayoutSettingsModel.create([{ ...input, requestSequence: 0 }], {
      session,
    });
    if (!created) throw new Error('Payout settings were not persisted.');
    return created.toObject();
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
  async annualTds(
    actor: Actor,
    partnerId: Types.ObjectId,
    from: Date,
    to: Date,
    session: ClientSession,
  ) {
    this.require(actor);
    const entries = await CommissionEntryModel.find({
      partnerId,
      type: 'commission',
      createdAt: { $gte: from, $lt: to },
    })
      .session(session)
      .select('amountPaise direction')
      .lean();
    return entries.reduce(
      (sum, entry) =>
        sum + (entry.direction === 'reversal' ? -entry.amountPaise : entry.amountPaise),
      0,
    );
  }
  async lockTds(
    actor: Actor,
    partnerId: Types.ObjectId,
    financialYear: string,
    session: ClientSession,
  ) {
    this.require(actor);
    await PayoutTdsLockModel.findOneAndUpdate(
      { partnerId, financialYear } as never,
      { $setOnInsert: { partnerId, financialYear }, $inc: { version: 1 } },
      { upsert: true, returnDocument: 'after', session },
    );
  }
  async tdsApplied(
    actor: Actor,
    partnerId: Types.ObjectId,
    financialYear: string,
    session: ClientSession,
  ) {
    this.require(actor);
    const rows = await PayoutRequestModel.find({
      partnerId,
      financialYear,
      status: { $in: ['batched', 'paid'] },
    } as never)
      .session(session)
      .select('tdsAppliedPaise')
      .lean();
    return (rows as Array<{ tdsAppliedPaise?: number }>).reduce(
      (sum, row) => sum + (row.tdsAppliedPaise ?? 0),
      0,
    );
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
    calculations?: Array<{
      requestId: Types.ObjectId;
      financialYear: string;
      tdsBasisPaise: number;
      tdsDuePaise: number;
      tdsAppliedPaise: number;
      tdsShortfallPaise: number;
    }>,
  ) {
    this.require(actor);
    for (const id of ids) {
      const calculation = calculations?.find((row) => String(row.requestId) === String(id));
      const { requestId: _requestId, ...storedCalculation } = calculation ?? {};
      const result = await PayoutRequestModel.updateOne(
        scopeToActor(actor, { _id: id, status: 'pending' }, 'partnerId') as never,
        { $set: { status: 'batched', batchId, ...storedCalculation } },
        { session },
      );
      if (result.modifiedCount !== 1)
        throw new Error('Payout requests changed during batch creation.');
    }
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
