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
}
