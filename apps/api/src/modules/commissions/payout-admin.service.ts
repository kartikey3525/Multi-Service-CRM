import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { LedgerRepository } from '../wallet/ledger.repository';
import { WalletRepository } from '../wallet/wallet.repository';
import {
  payoutCsv,
  computeAnnualTds,
  allocateTds,
  financialYearBounds,
  validateBankReference,
} from './payout-batch-rules';
import { PayoutAdminRepository } from './payout-admin.repository';
import { defaultPayoutSettings, parsePayoutSettings } from './payout-settings.rules';
import { AuditService } from '../identity/audit.service';
import type { Request } from 'express';

@Injectable()
export class PayoutAdminService {
  constructor(
    private readonly repo: PayoutAdminRepository,
    private readonly wallets: WalletRepository,
    private readonly ledger: LedgerRepository,
    private readonly audit: AuditService,
  ) {}
  private require(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsManage))
      throw new ConflictException('Payout management permission is required.');
  }
  async list(actor: Actor) {
    this.require(actor);
    return { items: await this.repo.pending(actor) };
  }
  async settings(actor: Actor) {
    const current = await this.repo.readSettings(actor);
    return current ?? defaultPayoutSettings;
  }
  async updateSettings(actor: Actor, request: Request, body: unknown) {
    const input = parsePayoutSettings(body);
    const session = await (await import('mongoose')).default.startSession();
    try {
      return await session.withTransaction(async () => {
        const before = await this.repo.readSettings(actor);
        const updated = await this.repo.upsertSettings(actor, input, session);
        await this.audit.record(
          request,
          {
            action: 'payout_settings_updated',
            entity: 'payout_settings',
            entityId: String(updated._id),
            before: before ?? null,
            after: updated,
          },
          session,
        );
        return updated;
      });
    } finally {
      await session.endSession();
    }
  }
  async createBatch(actor: Actor, body: unknown) {
    this.require(actor);
    const ids =
      body &&
      typeof body === 'object' &&
      Array.isArray((body as { requestIds?: unknown }).requestIds)
        ? (body as { requestIds: unknown[] }).requestIds
        : [];
    if (
      !ids.length ||
      ids.length > 500 ||
      !ids.every((id) => typeof id === 'string' && Types.ObjectId.isValid(id))
    )
      throw new BadRequestException('requestIds must contain 1-500 valid IDs.');
    const settings = await this.repo.settings();
    if (
      !settings ||
      !Number.isSafeInteger(settings.tdsRateBps) ||
      !Number.isSafeInteger(settings.tdsThresholdPaise)
    )
      throw new ConflictException({
        code: 'PAYOUTS_NOT_ENABLED',
        message: 'Approved TDS settings are required.',
      });
    const session = await (await import('mongoose')).default.startSession();
    try {
      return await session.withTransaction(async () => {
        const requests = await this.repo.requests(
          actor,
          (ids as string[]).map((id) => new Types.ObjectId(id)),
          session,
        );
        if (requests.length !== ids.length)
          throw new ConflictException('Only pending unbatched payout requests may be selected.');
        const rows = [] as Array<any>;
        const lockedYears = new Set<string>();
        for (const request of requests) {
          const fy = financialYearBounds(new Date());
          if (!lockedYears.has(`${request.partnerId}:${fy.name}`)) {
            await this.repo.lockTds(actor, request.partnerId, fy.name, session);
            lockedYears.add(`${request.partnerId}:${fy.name}`);
          }
          const basisPaise = Math.max(
            0,
            await this.repo.annualTds(actor, request.partnerId, fy.from, fy.to, session),
          );
          const due = computeAnnualTds(
            basisPaise,
            settings.tdsRateBps!,
            settings.tdsThresholdPaise!,
          );
          const alreadyAppliedPaise = await this.repo.tdsApplied(
            actor,
            request.partnerId,
            fy.name,
            session,
          );
          const allocation = allocateTds(due.duePaise, alreadyAppliedPaise, request.amountPaise);
          rows.push({
            request,
            grossPaise: request.amountPaise,
            tdsPaise: allocation.appliedPaise,
            netPaise: request.amountPaise - allocation.appliedPaise,
            financialYear: fy.name,
            tdsBasisPaise: basisPaise,
            tdsDuePaise: due.duePaise,
            tdsAppliedPaise: allocation.appliedPaise,
            tdsShortfallPaise: allocation.shortfallPaise,
          });
        }
        const totals = rows.reduce(
          (sum, row) => ({
            grossPaise: sum.grossPaise + row.grossPaise,
            tdsPaise: sum.tdsPaise + row.tdsPaise,
            netPaise: sum.netPaise + row.netPaise,
          }),
          { grossPaise: 0, tdsPaise: 0, netPaise: 0 },
        );
        if (![totals.grossPaise, totals.tdsPaise, totals.netPaise].every(Number.isSafeInteger))
          throw new ConflictException('Payout totals exceed safe integer paise.');
        const batch = await this.repo.createBatch(
          actor,
          {
            createdBy: new Types.ObjectId(actor.userId),
            totalPaise: totals.grossPaise,
            tdsPaise: totals.tdsPaise,
            netPaise: totals.netPaise,
            status: 'draft',
          },
          session,
        );
        await this.repo.createEntries(
          actor,
          rows.map((row) => ({
            batchId: batch._id,
            requestId: row.request._id,
            partnerId: row.request.partnerId,
            amountPaise: row.grossPaise,
            tdsPaise: row.tdsPaise,
            netPaise: row.netPaise,
            financialYear: row.financialYear,
            tdsBasisPaise: row.tdsBasisPaise,
            tdsDuePaise: row.tdsDuePaise,
            tdsAppliedPaise: row.tdsAppliedPaise,
            tdsShortfallPaise: row.tdsShortfallPaise,
          })),
          session,
        );
        await this.repo.markBatched(
          actor,
          requests.map((r) => r._id),
          batch._id,
          session,
          rows.map((row) => ({
            requestId: row.request._id,
            financialYear: row.financialYear,
            tdsBasisPaise: row.tdsBasisPaise,
            tdsDuePaise: row.tdsDuePaise,
            tdsAppliedPaise: row.tdsAppliedPaise,
            tdsShortfallPaise: row.tdsShortfallPaise,
          })),
        );
        await this.repo.audit(
          actor,
          'payout.batch_created',
          String(batch._id),
          { totalPaise: totals.grossPaise, tdsPaise: totals.tdsPaise, requestCount: rows.length },
          session,
        );
        return { id: String(batch._id), ...totals, status: 'draft' };
      });
    } finally {
      await session.endSession();
    }
  }
  async csv(actor: Actor, id: string) {
    this.require(actor);
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Batch ID is invalid.');
    const batch = await this.repo.findBatch(actor, new Types.ObjectId(id));
    const entries = await this.repo.entries(actor, new Types.ObjectId(id));
    return {
      filename: `payout-${id}.csv`,
      csv: payoutCsv(
        entries.map((entry) => ({
          reference: `payout-${String(entry.requestId).slice(-7)}`,
          amountPaise: entry.amountPaise,
          tdsPaise: entry.tdsPaise,
          netPaise: entry.netPaise,
          status: batch.status,
        })),
      ),
    };
  }
  async pay(actor: Actor, id: string, body: unknown) {
    this.require(actor);
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Batch ID is invalid.');
    const reference = validateBankReference(
      body && typeof body === 'object'
        ? (body as { bankReference?: unknown }).bankReference
        : undefined,
    );
    const session = await (await import('mongoose')).default.startSession();
    try {
      return await session.withTransaction(async () => {
        const batch = await this.repo.findBatch(actor, new Types.ObjectId(id), session);
        if (batch.status === 'paid')
          return { id, status: 'paid', bankReference: batch.bankReference };
        const entries = await this.repo.entries(actor, batch._id, session);
        for (const entry of entries) {
          const wallet = await this.wallets.findActiveWalletForPayout(
            actor,
            entry.partnerId,
            session,
          );
          const updated = await this.wallets.debitForPayout(
            actor,
            entry.partnerId,
            wallet._id,
            entry.amountPaise,
            session,
          );
          await this.ledger.appendPayoutDebit(
            actor,
            {
              partnerId: entry.partnerId,
              walletId: wallet._id,
              type: 'debit',
              amountPaise: entry.amountPaise,
              balanceAfterPaise: updated.balancePaise,
              referenceType: 'payout',
              referenceId: batch._id,
              idempotencyKey: `payout:${batch._id}:${entry.requestId}`,
              description: 'Payout batch settlement',
              createdBy: new Types.ObjectId(actor.userId),
            },
            session,
          );
        }
        const paid = await this.repo.markPaid(actor, batch._id, reference, session);
        if (!paid) throw new ConflictException('Payout batch was already paid.');
        await this.repo.markRequestsPaid(
          actor,
          entries.map((e) => e.requestId),
          session,
        );
        await this.repo.audit(
          actor,
          'payout.batch_paid',
          String(batch._id),
          { bankReference: reference, totalPaise: batch.totalPaise },
          session,
        );
        await this.repo.notify(
          actor,
          'payout_paid',
          { batchReference: String(batch._id).slice(-7) },
          session,
        );
        return { id, status: 'paid', bankReference: reference };
      });
    } finally {
      await session.endSession();
    }
  }
}
