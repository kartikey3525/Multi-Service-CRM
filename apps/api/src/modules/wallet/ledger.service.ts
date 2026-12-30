import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import type { TopupRecord } from './models';
import { LedgerRepository } from './ledger.repository';
import type { LedgerEntryRecord } from './ledger.models';
import { WalletRepository } from './wallet.repository';
import type { WalletRecord } from './models';
import type { WalletAdjustmentRecord } from './wallet-adjustment.models';

const financeLedgerQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    type: z.enum(['all', 'credit', 'debit']).default('all'),
    partnerId: z
      .string()
      .regex(/^[\da-f]{24}$/i)
      .optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

const partnerLedgerQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    type: z.enum(['all', 'credit', 'debit']).default('all'),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

@Injectable()
export class LedgerService {
  constructor(
    @Inject(LedgerRepository) private readonly ledger: LedgerRepository,
    @Inject(WalletRepository) private readonly wallets: WalletRepository,
  ) {}

  async listForFinance(actor: Actor, query: unknown) {
    const parsed = financeLedgerQuery.safeParse(query);
    if (!parsed.success) throw new BadRequestException('Invalid ledger filters.');
    const result = await this.ledger.listForFinance(actor, {
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      ...(parsed.data.type === 'all' ? {} : { type: parsed.data.type }),
      ...(parsed.data.partnerId ? { partnerId: new Types.ObjectId(parsed.data.partnerId) } : {}),
      ...(parsed.data.q ? { query: parsed.data.q } : {}),
    });
    return { ...result, page: parsed.data.page, pageSize: parsed.data.pageSize };
  }

  async listForPartner(actor: Actor, query: unknown) {
    const parsed = partnerLedgerQuery.safeParse(query);
    if (!parsed.success) throw new BadRequestException('Invalid ledger filters.');
    const result = await this.ledger.listForPartner(actor, {
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      ...(parsed.data.type === 'all' ? {} : { type: parsed.data.type }),
      ...(parsed.data.q ? { query: parsed.data.q } : {}),
    });
    return { ...result, page: parsed.data.page, pageSize: parsed.data.pageSize };
  }

  async findTopupCredit(actor: Actor, topupId: Types.ObjectId, session: ClientSession) {
    return this.ledger.findTopupCredit(actor, topupId, session);
  }

  async findWalletAdjustmentEntry(
    actor: Actor,
    adjustmentId: Types.ObjectId,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
      throw new ForbiddenException('Wallet adjustment permission is required.');
    return this.ledger.findWalletAdjustmentEntry(actor, adjustmentId, session);
  }

  presentWalletAdjustmentEntry(entry: {
    _id: Types.ObjectId;
    type: string;
    amountPaise: number;
    balanceAfterPaise: number;
    referenceType: string;
    referenceId: Types.ObjectId;
    description: string;
    createdAt: Date;
  }) {
    return {
      id: String(entry._id),
      type: entry.type,
      amountPaise: entry.amountPaise,
      balanceAfterPaise: entry.balanceAfterPaise,
      referenceType: entry.referenceType,
      referenceId: String(entry.referenceId),
      description: entry.description,
      createdAt: entry.createdAt,
    };
  }

  async postTopupCredit(
    actor: Actor,
    topup: TopupRecord & { _id: Types.ObjectId },
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletTopupApprove))
      throw new ForbiddenException('Top-up review permission is required to post a credit.');
    if (!Number.isSafeInteger(topup.amountPaise) || topup.amountPaise <= 0)
      throw new ConflictException('Top-up amount must be positive integer paise.');

    const idempotencyKey = this.ledger.topupIdempotencyKey(topup._id);
    const existing = await this.ledger.findForFinance(actor, idempotencyKey, session);
    if (existing) return existing;

    const wallet = await this.wallets.creditWalletForTopup(
      actor,
      {
        walletId: topup.walletId,
        partnerId: topup.partnerId,
        amountPaise: topup.amountPaise,
      },
      session,
    );
    const entry: Omit<LedgerEntryRecord, 'createdAt'> = {
      partnerId: topup.partnerId,
      walletId: topup.walletId,
      type: 'credit',
      amountPaise: topup.amountPaise,
      balanceAfterPaise: wallet.balancePaise,
      referenceType: 'topup',
      referenceId: topup._id,
      idempotencyKey,
      description: 'Approved wallet top-up',
      createdBy: new Types.ObjectId(actor.userId),
    };
    return this.ledger.appendTopupCredit(actor, entry, session);
  }

  async postWalletAdjustment(
    actor: Actor,
    adjustment: WalletAdjustmentRecord & { _id: Types.ObjectId },
    wallet: WalletRecord & { _id: Types.ObjectId },
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
      throw new ForbiddenException(
        'Wallet adjustment permission is required to post a ledger entry.',
      );
    if (!Number.isSafeInteger(adjustment.amountPaise) || adjustment.amountPaise <= 0)
      throw new ConflictException({
        code: 'WALLET_ADJUSTMENT_INVALID_AMOUNT',
        message: 'Adjustment amount must be positive integer paise.',
      });
    const entry: Omit<LedgerEntryRecord, 'createdAt'> = {
      partnerId: adjustment.partnerId,
      walletId: adjustment.walletId,
      type: adjustment.direction,
      amountPaise: adjustment.amountPaise,
      balanceAfterPaise: wallet.balancePaise,
      referenceType: 'adjustment',
      referenceId: adjustment._id,
      idempotencyKey: this.ledger.walletAdjustmentIdempotencyKey(adjustment._id),
      description: `Wallet adjustment ${adjustment.reasonCode}`,
      createdBy: new Types.ObjectId(actor.userId),
    };
    return this.ledger.appendWalletAdjustment(actor, entry, session);
  }
}
