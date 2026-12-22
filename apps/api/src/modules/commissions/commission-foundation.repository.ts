import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { scopeToActor, type Actor } from '../../common/actor';
import { CommissionEntryModel } from './commission.models';
import {
  PayoutBatchEntryModel,
  PayoutBatchModel,
  PayoutRequestModel,
  PayoutSettingsModel,
} from './payout.models';
import { Types } from 'mongoose';

@Injectable()
export class CommissionFoundationRepository {
  private require(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.permissions.has(permission))
      throw new ForbiddenException('Commission permission is required.');
  }

  listCommissions(
    actor: Actor,
    options: { page: number; pageSize: number; from?: Date | undefined; to?: Date | undefined },
  ) {
    this.require(actor, Permission.commissionsRead);
    const filter = scopeToActor(
      actor,
      {
        ...(actor.partnerId ? { partnerId: new Types.ObjectId(actor.partnerId) } : {}),
        ...(options.from || options.to
          ? {
              createdAt: {
                ...(options.from ? { $gte: options.from } : {}),
                ...(options.to ? { $lt: options.to } : {}),
              },
            }
          : {}),
      },
      'partnerId',
    );
    return this.page(filter, options);
  }

  annualCommissionEntries(actor: Actor, from: Date, to: Date) {
    this.require(actor, Permission.commissionsRead);
    const filter = scopeToActor(
      actor,
      {
        ...(actor.partnerId ? { partnerId: new Types.ObjectId(actor.partnerId) } : {}),
        createdAt: { $gte: from, $lt: to },
      },
      'partnerId',
    );
    return CommissionEntryModel.find(filter as never)
      .select('amountPaise direction createdAt')
      .sort({ createdAt: 1, _id: 1 })
      .limit(10_000)
      .lean();
  }

  listDownlineCommissions(
    actor: Actor,
    options: { page: number; pageSize: number; from?: Date | undefined; to?: Date | undefined },
  ) {
    this.require(actor, Permission.commissionsRead);
    const own = actor.partnerId;
    const downline = (actor.partnerPath ?? []).filter((id) => id !== own);
    const filter = scopeToActor(
      actor,
      {
        partnerId: { $in: downline.map((id) => new Types.ObjectId(id)) },
        ...(options.from || options.to
          ? {
              createdAt: {
                ...(options.from ? { $gte: options.from } : {}),
                ...(options.to ? { $lt: options.to } : {}),
              },
            }
          : {}),
      },
      'partnerId',
    );
    return this.page(filter, options);
  }

  private async page(
    filter: Record<string, unknown>,
    options: { page: number; pageSize: number; from?: Date | undefined; to?: Date | undefined },
  ) {
    const [items, total] = await Promise.all([
      CommissionEntryModel.find(filter as never)
        .sort({ createdAt: -1, _id: 1 })
        .skip((options.page - 1) * options.pageSize)
        .limit(options.pageSize)
        .lean(),
      CommissionEntryModel.countDocuments(filter as never),
    ]);
    return { items, total, page: options.page, pageSize: options.pageSize };
  }

  listPayoutRequests(actor: Actor) {
    this.require(actor, Permission.payoutsRead);
    return PayoutRequestModel.find(scopeToActor(actor, {}, 'partnerId') as never)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }

  listOwnPayoutRequests(actor: Actor, options: { page: number; pageSize: number }) {
    this.require(actor, Permission.payoutsRead);
    const filter = scopeToActor(actor, {}, 'partnerId');
    return Promise.all([
      PayoutRequestModel.find(filter as never)
        .select('amountPaise status createdAt idempotencyKey')
        .sort({ createdAt: -1, _id: 1 })
        .skip((options.page - 1) * options.pageSize)
        .limit(options.pageSize)
        .lean(),
      PayoutRequestModel.countDocuments(filter as never),
    ]).then(([items, total]) => ({ items, total, page: options.page, pageSize: options.pageSize }));
  }

  async createPayoutRequest(
    actor: Actor,
    input: { amountPaise: number; idempotencyKey: string; partnerId: Types.ObjectId },
    session: import('mongoose').ClientSession,
  ) {
    this.require(actor, Permission.payoutsRead);
    const [created] = await PayoutRequestModel.create([{ ...input, status: 'pending' }], {
      session,
    });
    return created?.toObject();
  }

  async findOwnPayoutByIdempotency(
    actor: Actor,
    idempotencyKey: string,
    session: import('mongoose').ClientSession,
  ) {
    this.require(actor, Permission.payoutsRead);
    return PayoutRequestModel.findOne(scopeToActor(actor, { idempotencyKey }, 'partnerId') as never)
      .session(session)
      .lean();
  }

  async payoutAmountsForPartner(
    actor: Actor,
    statuses: string[],
    session: import('mongoose').ClientSession,
  ) {
    this.require(actor, Permission.payoutsRead);
    return PayoutRequestModel.find(
      scopeToActor(actor, { status: { $in: statuses } }, 'partnerId') as never,
    )
      .session(session)
      .select('amountPaise')
      .lean();
  }

  async commissionAmountsForPartner(actor: Actor, session: import('mongoose').ClientSession) {
    this.require(actor, Permission.payoutsRead);
    return CommissionEntryModel.find(scopeToActor(actor, { type: 'commission' }, 'partnerId'))
      .session(session)
      .select('amountPaise')
      .lean();
  }

  async incrementPayoutSequence(
    settingsId: Types.ObjectId,
    session: import('mongoose').ClientSession,
  ) {
    return PayoutSettingsModel.updateOne(
      { _id: settingsId },
      { $inc: { requestSequence: 1 } },
      { session },
    );
  }

  getPayoutSettings() {
    return PayoutSettingsModel.findOne().where('approved').equals(true).lean();
  }

  listBatchEntries(actor: Actor, batchId: string) {
    this.require(actor, Permission.payoutsRead);
    return PayoutBatchEntryModel.find(scopeToActor(actor, { batchId }, 'partnerId') as never)
      .limit(100)
      .lean();
  }

  listBatches(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsRead))
      throw new ForbiddenException('Payout permission is required.');
    return PayoutBatchModel.find({} as never)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }
}
