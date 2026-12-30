import { ConflictException, Injectable, BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditModel, EmailOutboxModel } from '../identity/models';
import { AuthService } from '../identity/auth.service';
import type { Actor } from '../../common/actor';
import { PartnersRepository } from '../partners/partners.repository';
import { CommissionFoundationRepository } from './commission-foundation.repository';
import { availableCommissionPaise, validatePayoutAmount } from './payout-rules';
import mongoose from 'mongoose';

@Injectable()
export class PayoutPartnerService {
  constructor(
    private readonly foundation: CommissionFoundationRepository,
    private readonly partners: PartnersRepository,
    private readonly auth: AuthService,
  ) {}

  async create(actor: Actor, body: unknown) {
    if (!actor.partnerId) throw new ConflictException('Partner membership is missing.');
    if (!body || typeof body !== 'object')
      throw new BadRequestException('Payout request is invalid.');
    const input = body as { amountPaise?: unknown; idempotencyKey?: unknown; code?: unknown };
    const amountPaise = Number(input.amountPaise);
    const idempotencyKey =
      typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
    if (!idempotencyKey || idempotencyKey.length > 120)
      throw new BadRequestException('A valid idempotency key is required.');
    const settings = await this.foundation.getPayoutSettings();
    if (!settings?.approved || !Number.isSafeInteger(settings.minimumPayoutPaise))
      throw new ConflictException({
        code: 'PAYOUTS_NOT_ENABLED',
        message: 'Payout requests are not enabled.',
      });
    await this.auth.verifyPartnerStepUp(
      actor.userId,
      typeof input.code === 'string' ? input.code : '',
    );
    const partner = await this.partners.payoutEligibility(actor);
    if (
      !partner ||
      partner.status !== 'active' ||
      !partner.panEnc ||
      !partner.bankAccountEnc ||
      !partner.bankIfscEnc
    )
      throw new ConflictException(
        'Bank and PAN details must be configured before requesting a payout.',
      );
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(async () => {
        const existing = await this.foundation.findOwnPayoutByIdempotency(
          actor,
          idempotencyKey,
          session,
        );
        if (existing) {
          if (existing.amountPaise !== amountPaise)
            throw new ConflictException('Idempotency key was already used with different data.');
          return this.safe(existing);
        }
        const credits = await this.foundation.commissionAmountsForPartner(actor, session);
        const requests = await this.foundation.payoutAmountsForPartner(
          actor,
          ['pending', 'batched', 'paid'],
          session,
        );
        const available = availableCommissionPaise(
          credits.map((row) => row.amountPaise),
          requests.map((row) => row.amountPaise),
        );
        try {
          validatePayoutAmount(amountPaise, settings.minimumPayoutPaise, available);
        } catch (error) {
          if (error instanceof RangeError && error.message === 'PAYOUT_AMOUNT_BALANCE')
            throw new ConflictException('Payout amount exceeds the available commission balance.');
          if (error instanceof RangeError)
            throw new BadRequestException(
              'Payout amount must be a positive whole-paise amount at or above the minimum.',
            );
          throw error;
        }
        await this.foundation.incrementPayoutSequence(settings._id, session);
        const created = await this.foundation.createPayoutRequest(
          actor,
          {
            partnerId: new Types.ObjectId(actor.partnerId),
            amountPaise,
            idempotencyKey,
          },
          session,
        );
        if (!created) throw new ConflictException('Payout request could not be created.');
        await AuditModel.create(
          [
            {
              actorUserId: new Types.ObjectId(actor.userId),
              action: 'payout.requested',
              entity: 'payout_request',
              entityId: String(created._id),
              after: { amountPaise, status: 'pending' },
              createdAt: new Date(),
            },
          ],
          { session },
        );
        await EmailOutboxModel.create(
          [
            {
              to: partner.email,
              template: 'payout_requested',
              variables: { amountPaise: String(amountPaise) },
              status: 'pending',
              attempts: 0,
              nextAttemptAt: new Date(),
            },
          ],
          { session },
        );
        return this.safe(created);
      });
    } finally {
      await session.endSession();
    }
  }

  async list(actor: Actor, query: Record<string, unknown>) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
    const result = await this.foundation.listOwnPayoutRequests(actor, { page, pageSize });
    return { ...result, items: result.items.map((item) => this.safe(item)) };
  }

  private safe(item: { _id?: unknown; amountPaise: number; status: string; createdAt: Date }) {
    const id = String(item._id ?? '');
    return {
      reference: `payout-${id.slice(-7)}`,
      amountPaise: item.amountPaise,
      status: item.status,
      createdAt: new Date(item.createdAt).toISOString(),
    };
  }
}
