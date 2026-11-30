import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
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
  async listWallets(actor: Actor, afterWalletId?: Types.ObjectId) {
    requireFinanceRead(actor);
    const filter = afterWalletId ? { _id: { $gt: afterWalletId } } : {};
    // Named network-wide finance view. This admin-only bypass is guarded by wallet.read;
    // scopeToActor remains on every query to preserve repository policy.
    return WalletModel.find(scopeToActor(actor, filter, '_id'))
      .select('_id partnerId balancePaise heldPaise currency status')
      .sort({ _id: 1 })
      .limit(501)
      .lean();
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
