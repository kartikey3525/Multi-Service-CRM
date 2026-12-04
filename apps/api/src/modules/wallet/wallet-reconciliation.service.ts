import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import mongoose, { Types } from 'mongoose';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { WalletReconciliationRepository } from './wallet-reconciliation.repository';
import type { WalletReconciliationAlertRecord } from './wallet-reconciliation.models';

const listSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();
const runSchema = z
  .object({
    afterWalletId: z
      .string()
      .regex(/^[\da-f]{24}$/i)
      .optional(),
  })
  .strict();
const MAX_WALLETS_PER_RUN = 500;
const MAX_LEDGER_ENTRIES_PER_RUN = 500;
const MAX_ALERTS_PER_RUN = 500;
type WalletRequest = Request & { actor?: Actor };
type WalletForScan = {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  balancePaise: number;
  heldPaise: number;
  activeHoldPaise: number;
  holdPartnerMismatch: boolean;
};
type EntryForScan = {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  walletId: Types.ObjectId;
  type: 'credit' | 'debit';
  amountPaise: number;
  referenceType: 'topup' | 'order' | 'adjustment';
  referenceId: Types.ObjectId;
};

function requireFinanceRead(actor: Actor) {
  if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletRead))
    throw new ForbiddenException('Finance wallet read permission is required.');
}

function safePaise(value: bigint) {
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  if (value < -max || value > max) return undefined;
  return Number(value);
}

@Injectable()
export class WalletReconciliationService {
  constructor(
    @Inject(WalletReconciliationRepository)
    private readonly repository: WalletReconciliationRepository,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async listAlerts(actor: Actor, query: unknown) {
    requireFinanceRead(actor);
    const parsed = listSchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException('Reconciliation alert filters are invalid.');
    const result = await this.repository.listAlerts(actor, parsed.data);
    return {
      items: result.items.map((item) => ({
        id: String(item._id),
        partnerId: String(item.partnerId),
        walletId: String(item.walletId),
        kind: item.kind,
        details: item.details,
        firstSeenAt: item.firstSeenAt,
        lastSeenAt: item.lastSeenAt,
      })),
      total: result.total,
      ...parsed.data,
    };
  }

  async run(actor: Actor, request: WalletRequest, body: unknown) {
    requireFinanceRead(actor);
    const parsed = runSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException('Reconciliation cursor is invalid.');
    const runId = randomUUID();
    const afterWalletId = parsed.data.afterWalletId
      ? new Types.ObjectId(parsed.data.afterWalletId)
      : undefined;
    const walletBatch = await this.repository.listWallets(actor, afterWalletId);
    const wallets = walletBatch.slice(0, MAX_WALLETS_PER_RUN) as WalletForScan[];
    const hasMoreWallets = walletBatch.length > wallets.length;
    const alerts: WalletReconciliationAlertRecord[] = [];
    const walletResults: Array<{
      walletId: string;
      partnerId: string;
      storedBalancePaise: number;
      derivedBalancePaise: number | null;
      heldPaise: number;
      complete: boolean;
      matches: boolean | null;
    }> = [];
    const incompleteWalletIds: string[] = [];
    const unverifiableOrderReferences: Array<{ walletId: string; referenceId: string }> = [];
    let scannedWallets = 0;
    let scannedLedgerEntries = 0;
    let remainingEntryBudget = MAX_LEDGER_ENTRIES_PER_RUN;
    let lastScannedWalletId: string | undefined;
    let entryLimitReached = false;
    let alertLimitReached = false;

    const pushAlert = (
      wallet: WalletForScan,
      kind: WalletReconciliationAlertRecord['kind'],
      identity: string,
      details: Record<string, string | number>,
    ) => {
      if (alerts.length >= MAX_ALERTS_PER_RUN) {
        alertLimitReached = true;
        return;
      }
      const now = new Date();
      alerts.push({
        fingerprint: `${kind}:${String(wallet._id)}:${identity}`,
        partnerId: wallet.partnerId,
        walletId: wallet._id,
        kind,
        details,
        firstRunId: runId,
        lastRunId: runId,
        firstSeenAt: now,
        lastSeenAt: now,
        createdAt: now,
        updatedAt: now,
      });
    };

    for (const wallet of wallets) {
      if (remainingEntryBudget === 0) {
        entryLimitReached = true;
        break;
      }
      scannedWallets += 1;
      if (wallet.heldPaise !== wallet.activeHoldPaise || wallet.holdPartnerMismatch)
        pushAlert(wallet, 'orphan_hold', 'held', {
          heldPaise: wallet.heldPaise,
          activeHoldPaise: wallet.activeHoldPaise,
          ...(wallet.holdPartnerMismatch ? { reason: 'partner_mismatch' } : {}),
        });

      const entries = (await this.repository.listLedgerEntries(
        actor,
        wallet._id,
        remainingEntryBudget + 1,
      )) as EntryForScan[];
      const entriesTruncated = entries.length > remainingEntryBudget;
      const scannedEntries = entries.slice(0, remainingEntryBudget);
      scannedLedgerEntries += scannedEntries.length;
      remainingEntryBudget -= scannedEntries.length;
      if (entriesTruncated) {
        entryLimitReached = true;
        incompleteWalletIds.push(String(wallet._id));
        walletResults.push({
          walletId: String(wallet._id),
          partnerId: String(wallet.partnerId),
          storedBalancePaise: wallet.balancePaise,
          derivedBalancePaise: null,
          heldPaise: wallet.heldPaise,
          complete: false,
          matches: null,
        });
        lastScannedWalletId = String(wallet._id);
        break;
      }

      let credits = 0n;
      let debits = 0n;
      const byReference = new Map<string, EntryForScan[]>();
      for (const entry of scannedEntries) {
        const amount = BigInt(entry.amountPaise);
        if (entry.type === 'credit') credits += amount;
        else debits += amount;
        const key = `${entry.referenceType}:${String(entry.referenceId)}`;
        byReference.set(key, [...(byReference.get(key) ?? []), entry]);
      }
      const derivedBalancePaise = safePaise(credits - debits);
      if (derivedBalancePaise === undefined) {
        incompleteWalletIds.push(String(wallet._id));
      } else if (derivedBalancePaise !== wallet.balancePaise) {
        pushAlert(wallet, 'balance_mismatch', 'balance', {
          storedBalancePaise: wallet.balancePaise,
          derivedBalancePaise,
          creditPaise: credits.toString(),
          debitPaise: debits.toString(),
        });
      }

      const topupIds = new Map<string, Types.ObjectId>();
      const adjustmentIds = new Map<string, Types.ObjectId>();
      for (const [referenceKey, grouped] of byReference) {
        const first = grouped[0];
        if (!first) continue;
        if (grouped.length > 1) {
          pushAlert(wallet, 'duplicate_reference', referenceKey, {
            referenceType: first.referenceType,
            referenceId: String(first.referenceId),
            entryCount: grouped.length,
          });
        }
        if (first.referenceType === 'topup')
          topupIds.set(String(first.referenceId), first.referenceId);
        else if (first.referenceType === 'adjustment')
          adjustmentIds.set(String(first.referenceId), first.referenceId);
        else {
          unverifiableOrderReferences.push({
            walletId: String(wallet._id),
            referenceId: String(first.referenceId),
          });
        }
        if (alertLimitReached) break;
      }

      if (!alertLimitReached) {
        const [topups, adjustments] = await Promise.all([
          this.repository.existingTopups(actor, wallet.partnerId, [...topupIds.values()]),
          this.repository.existingAdjustments(actor, wallet.partnerId, [...adjustmentIds.values()]),
        ]);
        const topupsById = new Map(topups.map((item) => [String(item._id), item]));
        const adjustmentsById = new Map(adjustments.map((item) => [String(item._id), item]));
        for (const id of topupIds.keys()) {
          const topup = topupsById.get(id);
          const problem = !topup
            ? 'record_missing'
            : topup.status !== 'approved'
              ? 'status_not_approved'
              : String(topup.walletId) !== String(wallet._id)
                ? 'wallet_mismatch'
                : undefined;
          if (problem)
            pushAlert(wallet, 'missing_business_record', `topup:${id}`, {
              referenceType: 'topup',
              referenceId: id,
              problem,
            });
          if (alertLimitReached) break;
        }
        if (!alertLimitReached) {
          for (const id of adjustmentIds.keys()) {
            const adjustment = adjustmentsById.get(id);
            const problem = !adjustment
              ? 'record_missing'
              : adjustment.status !== 'approved'
                ? 'status_not_approved'
                : String(adjustment.walletId) !== String(wallet._id)
                  ? 'wallet_mismatch'
                  : undefined;
            if (problem)
              pushAlert(wallet, 'missing_business_record', `adjustment:${id}`, {
                referenceType: 'adjustment',
                referenceId: id,
                problem,
              });
            if (alertLimitReached) break;
          }
        }
      }
      if (alertLimitReached && !incompleteWalletIds.includes(String(wallet._id)))
        incompleteWalletIds.push(String(wallet._id));
      walletResults.push({
        walletId: String(wallet._id),
        partnerId: String(wallet.partnerId),
        storedBalancePaise: wallet.balancePaise,
        derivedBalancePaise: derivedBalancePaise ?? null,
        heldPaise: wallet.heldPaise,
        complete: derivedBalancePaise !== undefined && !alertLimitReached,
        matches:
          derivedBalancePaise === undefined ? null : derivedBalancePaise === wallet.balancePaise,
      });
      lastScannedWalletId = String(wallet._id);
      if (alertLimitReached) break;
    }

    const continuation =
      entryLimitReached || alertLimitReached || hasMoreWallets
        ? (lastScannedWalletId ?? (afterWalletId ? String(afterWalletId) : null))
        : null;
    const summary = {
      runId,
      scannedWallets,
      scannedLedgerEntries,
      walletResults,
      alertCount: alerts.length,
      byKind: {
        balance_mismatch: alerts.filter((item) => item.kind === 'balance_mismatch').length,
        orphan_hold: alerts.filter((item) => item.kind === 'orphan_hold').length,
        duplicate_reference: alerts.filter((item) => item.kind === 'duplicate_reference').length,
        missing_business_record: alerts.filter((item) => item.kind === 'missing_business_record')
          .length,
      },
      incompleteWalletIds,
      unverifiableOrderReferences,
      entryLimitReached,
      alertLimitReached,
      continuation,
    };

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await this.repository.persistAlerts(actor, alerts, session);
        await this.audit.record(
          request,
          {
            action: 'wallet.reconciliation_completed',
            entity: 'wallet_reconciliation_run',
            entityId: runId,
            after: {
              scannedWallets: summary.scannedWallets,
              scannedLedgerEntries: summary.scannedLedgerEntries,
              alertCount: summary.alertCount,
              incompleteWalletCount: summary.incompleteWalletIds.length,
              unverifiableOrderReferenceCount: summary.unverifiableOrderReferences.length,
              entryLimitReached: summary.entryLimitReached,
              alertLimitReached: summary.alertLimitReached,
              continuation: summary.continuation,
            },
          },
          session,
        );
      });
    } finally {
      await session.endSession();
    }
    return summary;
  }
}
