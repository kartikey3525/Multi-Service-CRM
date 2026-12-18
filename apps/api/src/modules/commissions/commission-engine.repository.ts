import { Injectable } from '@nestjs/common';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import {
  CommissionEntryModel,
  CommissionRuleModel,
  type CommissionEntryRecord,
  type CommissionRuleRecord,
} from './commission.models';

@Injectable()
export class CommissionEngineRepository {
  findRules(
    actor: Actor,
    input: { serviceId: Types.ObjectId; partnerId: Types.ObjectId },
    session: ClientSession,
  ) {
    return CommissionRuleModel.find(
      scopeToActor(
        actor,
        {
          active: true,
          $or: [
            { serviceId: input.serviceId },
            { partnerId: input.partnerId },
            { tier: { $exists: true } },
            { serviceId: { $exists: false }, partnerId: { $exists: false } },
          ],
        },
        'partnerId',
      ),
    )
      .session(session)
      .lean<CommissionRuleRecord[]>();
  }

  findEntry(
    actor: Actor,
    orderId: Types.ObjectId,
    session: ClientSession,
    partnerId?: Types.ObjectId,
  ) {
    return CommissionEntryModel.findOne(
      scopeToActor(
        actor,
        { orderId, type: 'commission', ...(partnerId ? { partnerId } : {}) },
        'partnerId',
      ),
    )
      .session(session)
      .lean<CommissionEntryRecord>();
  }

  async createEntry(
    actor: Actor,
    entry: Omit<CommissionEntryRecord, '_id' | 'createdAt'>,
    session: ClientSession,
  ) {
    const [created] = await CommissionEntryModel.create([{ ...entry, createdAt: new Date() }], {
      session,
    });
    return created?.toObject() as CommissionEntryRecord;
  }
}
