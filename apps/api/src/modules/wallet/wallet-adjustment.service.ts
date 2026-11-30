import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import mongoose, { Types } from 'mongoose';
import type { Request } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { EmailOutboxRepository } from '../notifications/email-outbox.repository';
import { PartnersRepository } from '../partners/partners.repository';
import { LedgerService } from './ledger.service';
import { WalletRepository } from './wallet.repository';
import { WalletAdjustmentRepository } from './wallet-adjustment.repository';
import type { WalletAdjustmentRecord } from './wallet-adjustment.models';

const createSchema = z
  .object({
    partnerId: z.string().regex(/^[\da-f]{24}$/i),
    direction: z.enum(['credit', 'debit']),
    reasonCode: z.enum(['manual_credit', 'manual_debit', 'correction']),
    amountPaise: z.number().int().positive().safe(),
    note: z.string().trim().min(1).max(500),
  })
  .strict()
  .refine(
    ({ direction, reasonCode }) =>
      (reasonCode === 'manual_credit' && direction === 'credit') ||
      (reasonCode === 'manual_debit' && direction === 'debit') ||
      reasonCode === 'correction',
    { message: 'The adjustment direction does not match its reason code.' },
  );

const listSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    status: z.enum(['all', 'pending', 'approved', 'rejected']).default('all'),
    partnerId: z
      .string()
      .regex(/^[\da-f]{24}$/i)
      .optional(),
  })
  .strict();

type WalletRequest = Request & { actor?: Actor };

function requireAdmin(actor: Actor) {
  if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
    throw new ForbiddenException('Wallet adjustment permission is required.');
}

function serializeAdjustment(adjustment: WalletAdjustmentRecord & { _id: Types.ObjectId }) {
  return {
    id: String(adjustment._id),
    partnerId: String(adjustment.partnerId),
    walletId: String(adjustment.walletId),
    direction: adjustment.direction,
    reasonCode: adjustment.reasonCode,
    amountPaise: adjustment.amountPaise,
    note: adjustment.note,
    status: adjustment.status,
    requestedByUserId: String(adjustment.requestedByUserId),
    approvedByUserId: adjustment.approvedByUserId ? String(adjustment.approvedByUserId) : null,
    approvedAt: adjustment.approvedAt ?? null,
    rejectedByUserId: adjustment.rejectedByUserId ? String(adjustment.rejectedByUserId) : null,
    rejectedAt: adjustment.rejectedAt ?? null,
    decisionNote: adjustment.decisionNote ?? null,
    createdAt: adjustment.createdAt,
  };
}

@Injectable()
export class WalletAdjustmentService {
  constructor(
    @Inject(WalletAdjustmentRepository) private readonly adjustments: WalletAdjustmentRepository,
    @Inject(WalletRepository) private readonly wallets: WalletRepository,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(EmailOutboxRepository) private readonly outbox: EmailOutboxRepository,
    @Inject(PartnersRepository) private readonly partners: PartnersRepository,
  ) {}

  async listTargets(actor: Actor) {
    requireAdmin(actor);
    const wallets = await this.wallets.listAdjustmentWallets(actor);
    const partnerIds = wallets.map((wallet) => wallet.partnerId);
    const partners = await this.partners.listWalletAdjustmentPartners(actor, partnerIds);
    const partnerById = new Map(partners.map((partner) => [String(partner._id), partner]));
    return {
      items: wallets.flatMap((wallet) => {
        const partner = partnerById.get(String(wallet.partnerId));
        return partner
          ? [
              {
                partnerId: String(wallet.partnerId),
                partnerCode: partner.code,
                partnerName: partner.businessName,
                city: partner.city,
                tier: partner.tier,
                balancePaise: wallet.balancePaise,
                currency: wallet.currency,
              },
            ]
          : [];
      }),
    };
  }

  async list(actor: Actor, query: unknown) {
    requireAdmin(actor);
    const parsed = listSchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException('Wallet adjustment filters are invalid.');
    const { page, pageSize, status, partnerId } = parsed.data;
    const result = await this.adjustments.list(actor, {
      page,
      pageSize,
      status,
      ...(partnerId ? { partnerId: new Types.ObjectId(partnerId) } : {}),
    });
    return {
      items: result.items.map((item) => serializeAdjustment(item as never)),
      total: result.total,
      page,
      pageSize,
    };
  }

  async create(actor: Actor, request: WalletRequest, body: unknown) {
    requireAdmin(actor);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Wallet adjustment details are invalid.');
    const input = parsed.data;
    const session = await mongoose.startSession();
    let created: (WalletAdjustmentRecord & { _id: Types.ObjectId }) | undefined;
    try {
      await session.withTransaction(async () => {
        const partnerId = new Types.ObjectId(input.partnerId);
        const wallet = await this.wallets.findWalletForAdjustment(actor, partnerId, session);
        const adjustment = await this.adjustments.create(
          actor,
          {
            partnerId,
            walletId: wallet._id,
            direction: input.direction,
            reasonCode: input.reasonCode,
            amountPaise: input.amountPaise,
            note: input.note,
          },
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'wallet.adjustment_requested',
            entity: 'wallet_adjustment',
            entityId: String(adjustment._id),
            before: null,
            after: {
              status: 'pending',
              partnerId: String(partnerId),
              direction: adjustment.direction,
              reasonCode: adjustment.reasonCode,
              amountPaise: adjustment.amountPaise,
            },
          },
          session,
        );
        created = adjustment as WalletAdjustmentRecord & { _id: Types.ObjectId };
      });
    } finally {
      await session.endSession();
    }
    if (!created) throw new Error('Wallet adjustment request was not created.');
    return { adjustment: serializeAdjustment(created) };
  }

  async approve(actor: Actor, request: WalletRequest, id: string) {
    requireAdmin(actor);
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid adjustment ID.');
    const adjustmentId = new Types.ObjectId(id);
    const session = await mongoose.startSession();
    let result:
      | {
          adjustment: WalletAdjustmentRecord & { _id: Types.ObjectId };
          walletBalancePaise: number;
          ledgerEntry: Record<string, unknown>;
          replay: boolean;
        }
      | undefined;
    try {
      await session.withTransaction(async () => {
        const current = await this.adjustments.findForApproval(actor, adjustmentId, session);
        if (current.status === 'approved') {
          const entry = await this.ledger.findWalletAdjustmentEntry(actor, adjustmentId, session);
          const wallet = await this.wallets.findWalletAfterAdjustment(
            actor,
            current.walletId,
            current.partnerId,
            session,
          );
          if (!entry || !wallet)
            throw new ConflictException({
              code: 'WALLET_ADJUSTMENT_INCOMPLETE',
              message: 'Approved adjustment records are incomplete. Contact finance support.',
            });
          result = {
            adjustment: current as WalletAdjustmentRecord & { _id: Types.ObjectId },
            walletBalancePaise: wallet.balancePaise,
            ledgerEntry: this.ledger.presentWalletAdjustmentEntry(entry),
            replay: true,
          };
          return;
        }
        if (String(current.requestedByUserId) === actor.userId)
          throw new ForbiddenException('A different finance admin must approve this request.');
        const approved = await this.adjustments.approvePending(actor, adjustmentId, session);
        const wallet = await this.wallets.applyManualAdjustment(
          actor,
          {
            partnerId: approved.partnerId,
            walletId: approved.walletId,
            direction: approved.direction,
            amountPaise: approved.amountPaise,
          },
          session,
        );
        const ledgerEntry = await this.ledger.postWalletAdjustment(
          actor,
          approved as WalletAdjustmentRecord & { _id: Types.ObjectId },
          wallet as never,
          session,
        );
        const partner = await this.partners.findWalletAdjustmentContact(
          actor,
          approved.partnerId,
          session,
        );
        if (!partner?.email)
          throw new ConflictException('Partner email is unavailable for the adjustment notice.');
        await this.audit.record(
          request,
          {
            action: 'wallet.adjustment_approved',
            entity: 'wallet_adjustment',
            entityId: String(approved._id),
            before: { status: 'pending' },
            after: {
              status: 'approved',
              partnerId: String(approved.partnerId),
              direction: approved.direction,
              reasonCode: approved.reasonCode,
              amountPaise: approved.amountPaise,
              ledgerEntryId: String(ledgerEntry._id),
            },
          },
          session,
        );
        await this.outbox.queueWalletAdjustmentNotice(
          actor,
          {
            to: partner.email,
            amountPaise: approved.amountPaise,
            direction: approved.direction,
          },
          session,
        );
        result = {
          adjustment: approved as WalletAdjustmentRecord & { _id: Types.ObjectId },
          walletBalancePaise: wallet.balancePaise,
          ledgerEntry: this.ledger.presentWalletAdjustmentEntry(ledgerEntry),
          replay: false,
        };
      });
    } finally {
      await session.endSession();
    }
    if (!result) throw new NotFoundException('Wallet adjustment request not found.');
    return {
      adjustment: serializeAdjustment(result.adjustment),
      wallet: { balancePaise: result.walletBalancePaise, currency: 'INR' },
      ledgerEntry: result.ledgerEntry,
      replay: result.replay,
    };
  }

  async reject(actor: Actor, request: WalletRequest, id: string, body: unknown) {
    requireAdmin(actor);
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid adjustment ID.');
    const parsed = z
      .object({ reason: z.string().trim().min(1).max(500) })
      .strict()
      .safeParse(body);
    if (!parsed.success) throw new BadRequestException('A rejection reason is required.');
    const adjustmentId = new Types.ObjectId(id);
    const session = await mongoose.startSession();
    let rejected: (WalletAdjustmentRecord & { _id: Types.ObjectId }) | undefined;
    try {
      await session.withTransaction(async () => {
        const current = await this.adjustments.findForApproval(actor, adjustmentId, session);
        if (String(current.requestedByUserId) === actor.userId)
          throw new ForbiddenException('A different finance admin must review this request.');
        const result = await this.adjustments.rejectPending(
          actor,
          adjustmentId,
          parsed.data.reason,
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'wallet.adjustment_rejected',
            entity: 'wallet_adjustment',
            entityId: String(adjustmentId),
            before: { status: 'pending' },
            after: {
              status: 'rejected',
              partnerId: String(result.partnerId),
              direction: result.direction,
              reasonCode: result.reasonCode,
              amountPaise: result.amountPaise,
            },
          },
          session,
        );
        rejected = result as WalletAdjustmentRecord & { _id: Types.ObjectId };
      });
    } finally {
      await session.endSession();
    }
    if (!rejected) throw new NotFoundException('Wallet adjustment request not found.');
    return { adjustment: serializeAdjustment(rejected) };
  }
}
