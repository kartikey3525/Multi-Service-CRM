import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import type { Actor } from '../../common/actor';
import { EmailOutboxModel } from '../identity/models';

/** Repository for global system email queue records, which are not partner-owned data. */
@Injectable()
export class EmailOutboxRepository {
  queueTopupApproval(
    actor: Actor,
    input: { to: string; amountPaise: number },
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletTopupApprove))
      throw new ForbiddenException(
        'Top-up review permission is required to queue approval notice.',
      );
    if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)
      throw new Error('Top-up approval notice amount must be positive integer paise.');
    return EmailOutboxModel.create(
      [
        {
          to: input.to,
          template: 'wallet_topup_approved',
          variables: { amountPaise: String(input.amountPaise) },
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      ],
      { session },
    );
  }

  queueTopupRejection(
    actor: Actor,
    input: { to: string; amountPaise: number; reason: string },
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletTopupApprove))
      throw new ForbiddenException(
        'Top-up review permission is required to queue rejection notice.',
      );
    if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)
      throw new Error('Top-up rejection notice amount must be positive integer paise.');
    return EmailOutboxModel.create(
      [
        {
          to: input.to,
          template: 'wallet_topup_rejected',
          variables: {
            amountPaise: String(input.amountPaise),
            reason: input.reason,
          },
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      ],
      { session },
    );
  }

  queueWalletAdjustmentNotice(
    actor: Actor,
    input: { to: string; amountPaise: number; direction: 'credit' | 'debit' },
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
      throw new ForbiddenException(
        'Wallet adjustment permission is required to queue the partner notice.',
      );
    if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)
      throw new Error('Wallet adjustment notice amount must be positive integer paise.');
    return EmailOutboxModel.create(
      [
        {
          to: input.to,
          template: 'wallet_adjustment_applied',
          variables: {
            amountPaise: String(input.amountPaise),
            direction: input.direction,
          },
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      ],
      { session },
    );
  }

  queuePartnerWelcome(
    actor: Actor,
    input: { to: string; partnerName: string; loginUrl: string },
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.paymentsRecord))
      throw new ForbiddenException(
        'Payment recording permission is required to queue activation email.',
      );

    return EmailOutboxModel.create(
      [
        {
          to: input.to,
          template: 'partner_welcome',
          variables: { partnerName: input.partnerName, loginUrl: input.loginUrl },
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      ],
      { session },
    );
  }
}
