import { ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import type { TopupRecord } from './models';
import { LedgerRepository } from './ledger.repository';
import type { LedgerEntryRecord } from './ledger.models';
import { WalletRepository } from './wallet.repository';

@Injectable()
export class LedgerService {
  constructor(
    @Inject(LedgerRepository) private readonly ledger: LedgerRepository,
    @Inject(WalletRepository) private readonly wallets: WalletRepository,
  ) {}

  async findTopupCredit(actor: Actor, topupId: Types.ObjectId, session: ClientSession) {
    return this.ledger.findTopupCredit(actor, topupId, session);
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
}
