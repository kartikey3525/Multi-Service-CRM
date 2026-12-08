import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import mongoose, { Types, type ClientSession } from 'mongoose';
import { OrderHoldModel } from '../orders/order-hold.models';
import { scopeToActor, type Actor } from '../../common/actor';
import { WalletAdjustmentModel } from './wallet-adjustment.models';
import { LedgerEntryModel } from './ledger.models';
import { TopupModel, WalletModel } from './models';
import {
  WalletReconciliationAlertModel,
  type WalletReconciliationAlertRecord,
} from './wallet-reconciliation.models';

function requireFinanceRead(actor: Actor) {
  if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletRead))
    throw new ForbiddenException('Finance wallet read permission is required.');
}

@Injectable()
export class WalletReconciliationRepository {
  async flagOrderHoldMismatch(
    actor: Actor,
    input: { partnerId: Types.ObjectId; walletId: Types.ObjectId; orderId: Types.ObjectId },
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.ordersProcess))
      throw new ForbiddenException('Order processing permission is required for reconciliation.');
    const now = new Date();
    const fingerprint = `order-hold-mismatch:${input.orderId.toHexString()}`;
    await WalletReconciliationAlertModel.updateOne(
      scopeToActor(actor, { fingerprint, partnerId: input.partnerId }, 'partnerId'),
      {
        $set: {
          lastRunId: fingerprint,
          lastSeenAt: now,
          kind: 'orphan_hold',
          details: { orderId: input.orderId.toHexString(), reason: 'ORDER_HOLD_MISMATCH' },
        },
        $setOnInsert: {
          fingerprint,
          partnerId: input.partnerId,
          walletId: input.walletId,
          firstRunId: fingerprint,
          firstSeenAt: now,
        },
      },
      { upsert: true },
    );
  }

  async listWallets(actor: Actor, afterWalletId?: Types.ObjectId) {
    requireFinanceRead(actor);
    const filter = afterWalletId ? { _id: { $gt: afterWalletId } } : {};
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const wallets = await WalletModel.find(scopeToActor(actor, filter, '_id'))
            .select('_id partnerId balancePaise heldPaise currency status')
            .sort({ _id: 1 })
            .limit(501)
            .session(session)
            .lean();
          const holds = await OrderHoldModel.aggregate<{
            _id: { walletId: Types.ObjectId; partnerId: Types.ObjectId };
            totalPaise: number;
          }>([
            {
              $match: scopeToActor(
                actor,
                {
                  walletId: { $in: wallets.map((wallet) => wallet._id) },
                  status: 'active',
                },
                'partnerId',
              ),
            },
            {
              $group: {
                _id: { walletId: '$walletId', partnerId: '$partnerId' },
                totalPaise: { $sum: '$amountPaise' },
              },
            },
          ]).session(session);
          const totals = new Map<string, number>();
          const partners = new Map(
            wallets.map((wallet) => [String(wallet._id), String(wallet.partnerId)]),
          );
          const wrongPartner = new Set<string>();
          for (const hold of holds) {
            const key = String(hold._id.walletId);
            if (partners.get(key) !== String(hold._id.partnerId)) wrongPartner.add(key);
            else totals.set(key, hold.totalPaise);
          }
          return wallets.map((wallet) => ({
            ...wallet,
            activeHoldPaise: totals.get(String(wallet._id)) ?? 0,
            holdPartnerMismatch: wrongPartner.has(String(wallet._id)),
          }));
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } finally {
      await session.endSession();
    }
  }

  async listLedgerEntries(actor: Actor, walletId: Types.ObjectId, limit: number) {
    requireFinanceRead(actor);
    // Named network-wide finance view; walletId was obtained from the scoped wallet list.
    return LedgerEntryModel.find(scopeToActor(actor, { walletId }, 'partnerId'))
      .select('_id partnerId walletId type amountPaise referenceType referenceId createdAt')
      .sort({ createdAt: 1, _id: 1 })
      .limit(Math.min(Math.max(1, limit), 501))
      .lean();
  }

  async existingTopups(actor: Actor, partnerId: Types.ObjectId, ids: Types.ObjectId[]) {
    requireFinanceRead(actor);
    if (!ids.length) return [];
    return TopupModel.find(scopeToActor(actor, { partnerId, _id: { $in: ids } }, 'partnerId'))
      .select('_id walletId status')
      .lean();
  }

  async existingAdjustments(actor: Actor, partnerId: Types.ObjectId, ids: Types.ObjectId[]) {
    requireFinanceRead(actor);
    if (!ids.length) return [];
    return WalletAdjustmentModel.find(
      scopeToActor(actor, { partnerId, _id: { $in: ids } }, 'partnerId'),
    )
      .select('_id walletId status')
      .lean();
  }

  async persistAlerts(
    actor: Actor,
    alerts: WalletReconciliationAlertRecord[],
    session: ClientSession,
  ) {
    requireFinanceRead(actor);
    const now = new Date();
    if (!alerts.length) return;
    await WalletReconciliationAlertModel.bulkWrite(
      alerts.map((alert) => ({
        updateOne: {
          filter: scopeToActor(
            actor,
            { fingerprint: alert.fingerprint, partnerId: alert.partnerId },
            'partnerId',
          ),
          update: {
            $set: {
              lastRunId: alert.lastRunId,
              lastSeenAt: now,
              details: alert.details,
              kind: alert.kind,
            },
            $setOnInsert: {
              fingerprint: alert.fingerprint,
              partnerId: alert.partnerId,
              walletId: alert.walletId,
              firstRunId: alert.firstRunId,
              firstSeenAt: now,
            },
          },
          upsert: true,
        },
      })),
      { session, ordered: true },
    );
  }

  async listAlerts(actor: Actor, input: { page: number; pageSize: number }) {
    requireFinanceRead(actor);
    const filter = {};
    const [items, total] = await Promise.all([
      WalletReconciliationAlertModel.find(scopeToActor(actor, filter, 'partnerId'))
        .sort({ lastSeenAt: -1, _id: -1 })
        .skip((input.page - 1) * input.pageSize)
        .limit(input.pageSize)
        .lean(),
      WalletReconciliationAlertModel.countDocuments(scopeToActor(actor, filter, 'partnerId')),
    ]);
    return { items, total };
  }
}
