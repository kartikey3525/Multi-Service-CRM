import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { LedgerEntryModel, type LedgerEntryRecord } from './ledger.models';

function requireFinanceAdmin(actor: Actor) {
  if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletTopupApprove))
    throw new ForbiddenException('Top-up review permission is required for ledger posting.');
}

/** Ledger queries and appends are isolated behind this repository; records are append-only. */
@Injectable()
export class LedgerRepository {
  async appendCommissionCredit(
    actor: Actor,
    input: Omit<LedgerEntryRecord, 'createdAt'>,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.ordersProcess))
      throw new ForbiddenException(
        'Order processing permission is required for commission credit.',
      );
    const existing = await LedgerEntryModel.findOne(
      scopeToActor(
        actor,
        { idempotencyKey: input.idempotencyKey, partnerId: input.partnerId },
        'partnerId',
      ),
    )
      .session(session)
      .lean();
    if (existing) return existing;
    const [entry] = await LedgerEntryModel.create([{ ...input, createdAt: new Date() }], {
      session,
    });
    return entry?.toObject();
  }
  async appendOrderDebit(
    actor: Actor,
    input: Omit<LedgerEntryRecord, 'createdAt'>,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.ordersProcess))
      throw new ForbiddenException('Order processing permission is required for settlement.');
    const existing = await LedgerEntryModel.findOne(
      scopeToActor(actor, { idempotencyKey: input.idempotencyKey }, 'partnerId'),
    )
      .session(session)
      .lean();
    if (existing) return existing;
    const [entry] = await LedgerEntryModel.create([{ ...input, createdAt: new Date() }], {
      session,
    });
    if (!entry) throw new Error('Order debit ledger entry was not persisted.');
    return entry.toObject();
  }

  async appendOrderHoldRelease(
    actor: Actor,
    input: Omit<LedgerEntryRecord, 'createdAt'>,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.ordersProcess))
      throw new ForbiddenException('Order processing permission is required for hold release.');
    const existing = await LedgerEntryModel.findOne(
      scopeToActor(
        actor,
        { idempotencyKey: input.idempotencyKey, partnerId: input.partnerId },
        'partnerId',
      ),
    )
      .session(session)
      .lean();
    if (existing) return existing;
    const [entry] = await LedgerEntryModel.create([{ ...input, createdAt: new Date() }], {
      session,
    });
    if (!entry) throw new Error('Order hold release ledger entry was not persisted.');
    return entry.toObject();
  }
  async listForFinance(
    actor: Actor,
    input: {
      page: number;
      pageSize: number;
      type?: 'credit' | 'debit';
      partnerId?: Types.ObjectId;
      query?: string;
    },
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletRead))
      throw new ForbiddenException('Finance ledger read permission is required.');
    const filter: Record<string, unknown> = {};
    if (input.type) filter.type = input.type;
    if (input.partnerId) filter.partnerId = input.partnerId;
    const query = input.query?.trim();
    if (query) {
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const search: Record<string, unknown>[] = [
        { description: { $regex: escaped, $options: 'i' } },
      ];
      if (Types.ObjectId.isValid(query)) {
        const objectId = new Types.ObjectId(query);
        search.push(
          { _id: objectId },
          { partnerId: objectId },
          { walletId: objectId },
          { referenceId: objectId },
        );
      }
      filter.$or = search;
    }
    // Named admin bypass: this is the network-wide finance ledger screen and requires
    // the admin-only wallet.read permission. Keep the actor scoping helper on every query.
    const [items, total] = await Promise.all([
      LedgerEntryModel.find(scopeToActor(actor, filter, 'partnerId'))
        .select(
          'partnerId walletId type amountPaise balanceAfterPaise referenceType referenceId description createdAt',
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip((input.page - 1) * input.pageSize)
        .limit(input.pageSize)
        .lean(),
      LedgerEntryModel.countDocuments(scopeToActor(actor, filter, 'partnerId')),
    ]);
    return { items, total };
  }

  async listForPartner(
    actor: Actor,
    input: { page: number; pageSize: number; type?: 'credit' | 'debit'; query?: string },
  ) {
    if (actor.kind !== 'partner' || !actor.permissions.has(Permission.walletRead))
      throw new ForbiddenException('Partner wallet ledger read permission is required.');
    const filter: Record<string, unknown> = {};
    if (input.type) filter.type = input.type;
    const query = input.query?.trim();
    if (query) {
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const search: Record<string, unknown>[] = [
        { description: { $regex: escaped, $options: 'i' } },
      ];
      if (Types.ObjectId.isValid(query)) {
        search.push({ _id: new Types.ObjectId(query) }, { referenceId: new Types.ObjectId(query) });
      }
      filter.$or = search;
    }
    const scoped = scopeToActor(actor, filter, 'partnerId');
    const [items, total] = await Promise.all([
      LedgerEntryModel.find(scoped)
        .select(
          'partnerId walletId type amountPaise balanceAfterPaise referenceType referenceId description createdAt',
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip((input.page - 1) * input.pageSize)
        .limit(input.pageSize)
        .lean(),
      LedgerEntryModel.countDocuments(scoped),
    ]);
    return { items, total };
  }

  async findForFinance(actor: Actor, idempotencyKey: string, session: ClientSession) {
    requireFinanceAdmin(actor);
    return LedgerEntryModel.findOne(scopeToActor(actor, { idempotencyKey }, 'partnerId'))
      .session(session)
      .lean();
  }

  async findTopupCredit(actor: Actor, topupId: Types.ObjectId, session: ClientSession) {
    requireFinanceAdmin(actor);
    return LedgerEntryModel.findOne(
      scopeToActor(actor, { referenceType: 'topup', referenceId: topupId }, 'partnerId'),
    )
      .session(session)
      .lean();
  }

  async appendTopupCredit(
    actor: Actor,
    input: Omit<LedgerEntryRecord, 'createdAt'>,
    session: ClientSession,
  ) {
    requireFinanceAdmin(actor);
    // Named admin finance bypass: caller can only supply a partner ID from a top-up
    // already found through the finance-scoped WalletRepository.
    scopeToActor(actor, { partnerId: input.partnerId }, 'partnerId');
    const [entry] = await LedgerEntryModel.create([{ ...input, createdAt: new Date() }], {
      session,
    });
    if (!entry) throw new Error('Ledger credit was not persisted.');
    return entry.toObject();
  }

  topupIdempotencyKey(topupId: Types.ObjectId | string) {
    return `topup-approval:${String(topupId)}`;
  }

  async findWalletAdjustmentEntry(
    actor: Actor,
    adjustmentId: Types.ObjectId,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
      throw new ForbiddenException('Wallet adjustment permission is required for ledger posting.');
    return LedgerEntryModel.findOne(
      scopeToActor(
        actor,
        {
          idempotencyKey: this.walletAdjustmentIdempotencyKey(adjustmentId),
          referenceType: 'adjustment',
          referenceId: adjustmentId,
        },
        'partnerId',
      ),
    )
      .session(session)
      .lean();
  }

  async appendWalletAdjustment(
    actor: Actor,
    input: Omit<LedgerEntryRecord, 'createdAt'>,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
      throw new ForbiddenException('Wallet adjustment permission is required for ledger posting.');
    // Named finance-admin bypass: the referenced pending request was loaded through this
    // permission-checked repository; scopeToActor remains part of the insert boundary.
    scopeToActor(actor, { partnerId: input.partnerId }, 'partnerId');
    const [entry] = await LedgerEntryModel.create([{ ...input, createdAt: new Date() }], {
      session,
    });
    if (!entry) throw new Error('Wallet adjustment ledger entry was not persisted.');
    return entry.toObject();
  }

  async appendPayoutDebit(
    actor: Actor,
    input: Omit<LedgerEntryRecord, 'createdAt'>,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsManage))
      throw new ForbiddenException('Payout management permission is required for ledger posting.');
    scopeToActor(actor, { partnerId: input.partnerId }, 'partnerId');
    const existing = await LedgerEntryModel.findOne(
      scopeToActor(actor, { idempotencyKey: input.idempotencyKey }, 'partnerId'),
    )
      .session(session)
      .lean();
    if (existing) return existing;
    const [entry] = await LedgerEntryModel.create([{ ...input, createdAt: new Date() }], {
      session,
    });
    if (!entry) throw new Error('Payout ledger entry was not persisted.');
    return entry.toObject();
  }

  walletAdjustmentIdempotencyKey(adjustmentId: Types.ObjectId | string) {
    return `wallet-adjustment:${String(adjustmentId)}`;
  }
}
