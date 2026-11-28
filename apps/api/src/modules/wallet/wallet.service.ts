import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { EmailOutboxRepository } from '../notifications/email-outbox.repository';
import { PartnersRepository } from '../partners/partners.repository';
import { normalizeTopupReference } from './topup-reference';
import { LedgerService } from './ledger.service';
import type { TopupRecord } from './models';
import type { LedgerEntryRecord } from './ledger.models';
import { WalletRepository } from './wallet.repository';

export const WALLET_OBJECT_STORAGE = Symbol('WALLET_OBJECT_STORAGE');
export interface TopupProofFile {
  buffer: Buffer;
  size: number;
  mimetype: string;
}

const maximumProofBytes = 10 * 1024 * 1024;
const proofTypes = new Map([
  [
    'application/pdf',
    { extension: 'pdf', matches: (b: Buffer) => b.subarray(0, 5).toString() === '%PDF-' },
  ],
  [
    'image/jpeg',
    { extension: 'jpg', matches: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  ],
  [
    'image/png',
    {
      extension: 'png',
      matches: (b: Buffer) =>
        b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    },
  ],
]);
const topupRequestSchema = z.object({
  amountPaise: z.coerce.number().int().positive().safe(),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reference: z.string().trim().min(1).max(120),
});
const financeQueueQuery = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
  status: z.enum(['all', 'pending', 'approved', 'rejected']).default('pending'),
});
const topupRejectionSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((reason) => !/[\r\n]/.test(reason)),
  })
  .strict();

@Injectable()
export class WalletService {
  private readonly bucket = process.env.S3_BUCKET ?? 'crm-private-files';

  constructor(
    @Inject(WalletRepository) private readonly wallets: WalletRepository,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(EmailOutboxRepository) private readonly emailOutbox: EmailOutboxRepository,
    @Inject(PartnersRepository) private readonly partners: PartnersRepository,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(WALLET_OBJECT_STORAGE) private readonly storage: S3Client,
  ) {}

  async getCurrentPartnerWallet(actor: Actor) {
    if (actor.kind !== 'partner' || !actor.partnerId)
      throw new ForbiddenException('An active partner membership is required.');
    const wallet = await this.wallets.findForActor(actor, actor.partnerId);
    if (!wallet) throw new NotFoundException('Wallet not found.');
    return { wallet };
  }

  async listTopupRequests(actor: Actor) {
    const items = await this.wallets.listTopupRequests(actor);
    return { items, total: items.length, page: 1, pageSize: 100 };
  }

  async listPendingTopupsForFinance(actor: Actor, query: unknown) {
    const parsed = financeQueueQuery.safeParse(query);
    if (!parsed.success) throw new BadRequestException('Top-up queue pagination is invalid.');
    const { page, pageSize, status } = parsed.data;
    const { items, total } = await this.wallets.listTopupsForFinance(actor, page, pageSize, status);
    return {
      items: items.map((topup) => ({
        id: String(topup._id),
        partnerId: String(topup.partnerId),
        walletId: String(topup.walletId),
        amountPaise: topup.amountPaise,
        paymentDate: topup.paymentDate,
        reference: topup.reference,
        requestedByUserId: topup.requestedByUserId ? String(topup.requestedByUserId) : null,
        approvedByUserId: topup.approvedByUserId ? String(topup.approvedByUserId) : null,
        approvedAt: topup.approvedAt ?? null,
        rejectionReason: topup.rejectionReason ?? null,
        status: topup.status,
        proof: { contentType: topup.proofContentType, sizeBytes: topup.proofSizeBytes },
        createdAt: topup.createdAt,
      })),
      total,
      page,
      pageSize,
    };
  }

  async getTopupDetailsForFinance(actor: Actor, topupId: string) {
    if (!Types.ObjectId.isValid(topupId)) throw new BadRequestException('Invalid top-up ID.');
    const result = await this.wallets.findTopupDetailsForFinance(
      actor,
      new Types.ObjectId(topupId),
    );
    const partner = await this.partners.findTopupReviewPartner(actor, result.topup.partnerId);
    return {
      topup: {
        id: String(result.topup._id),
        partnerId: String(result.topup.partnerId),
        partnerName: partner?.businessName ?? 'Partner account',
        walletId: String(result.topup.walletId),
        amountPaise: result.topup.amountPaise,
        paymentDate: result.topup.paymentDate,
        reference: result.topup.reference,
        status: result.topup.status,
        proof: {
          contentType: result.topup.proofContentType,
          sizeBytes: result.topup.proofSizeBytes,
        },
        rejectionReason: result.topup.rejectionReason ?? null,
        createdAt: result.topup.createdAt,
      },
      history: result.history.map((event) => ({
        action: event.action,
        actorUserId: String(event.actorUserId),
        createdAt: event.createdAt,
        before: event.before,
        after: event.after,
      })),
    };
  }

  async approveTopupRequest(actor: Actor, request: Request, topupId: string) {
    if (!Types.ObjectId.isValid(topupId)) throw new BadRequestException('Invalid top-up ID.');
    const id = new Types.ObjectId(topupId);
    const session = await mongoose.startSession();
    let result:
      | {
          topup: TopupRecord & { _id: Types.ObjectId };
          ledgerEntry: LedgerEntryRecord & { _id: Types.ObjectId };
          balancePaise: number;
          replay: boolean;
        }
      | undefined;
    try {
      await session.withTransaction(async () => {
        const current = await this.wallets.findTopupForApproval(actor, id, session);
        if (!current) throw new NotFoundException('Top-up request not found.');
        if (current.status === 'rejected')
          throw new ConflictException('Rejected top-ups cannot be approved.');
        if (current.status === 'approved') {
          const ledgerEntry = await this.ledger.findTopupCredit(actor, id, session);
          const wallet = await this.wallets.findWalletAfterApproval(
            actor,
            current.walletId,
            current.partnerId,
            session,
          );
          if (!ledgerEntry || !wallet)
            throw new ConflictException('Approved top-up ledger state is incomplete.');
          result = {
            topup: current as TopupRecord & { _id: Types.ObjectId },
            ledgerEntry,
            balancePaise: wallet.balancePaise,
            replay: true,
          };
          return;
        }
        if (current.requestedByUserId && String(current.requestedByUserId) === actor.userId)
          throw new ForbiddenException('The requester cannot approve their own top-up.');
        const updated = await this.wallets.approvePendingTopup(actor, id, session);
        if (!updated)
          throw new ConflictException('Top-up request changed during review. Refresh and retry.');
        const ledgerEntry = await this.ledger.postTopupCredit(actor, updated, session);
        const contact = await this.partners.findTopupFinanceContact(
          actor,
          updated.partnerId,
          session,
        );
        if (!contact?.email)
          throw new ConflictException('Top-up partner email is unavailable for approval notice.');
        await this.audit.record(
          request,
          {
            action: 'wallet.topup_approved',
            entity: 'wallet_topup',
            entityId: String(updated._id),
            before: { status: 'pending' },
            after: {
              status: 'approved',
              partnerId: String(updated.partnerId),
              amountPaise: updated.amountPaise,
              ledgerEntryId: String(ledgerEntry._id),
            },
          },
          session,
        );
        await this.emailOutbox.queueTopupApproval(
          actor,
          { to: contact.email, amountPaise: updated.amountPaise },
          session,
        );
        const wallet = await this.wallets.findWalletAfterApproval(
          actor,
          updated.walletId,
          updated.partnerId,
          session,
        );
        if (!wallet) throw new ConflictException('Wallet disappeared during top-up approval.');
        result = {
          topup: updated as TopupRecord & { _id: Types.ObjectId },
          ledgerEntry,
          balancePaise: wallet.balancePaise,
          replay: false,
        };
      });
    } catch (error) {
      const duplicate = error as { code?: number; keyPattern?: Record<string, unknown> };
      if (duplicate.code === 11000 && duplicate.keyPattern?.referenceKey)
        throw new ConflictException({
          code: 'TOPUP_REFERENCE_DUPLICATE',
          message: 'This payment reference has already been submitted.',
        });
      throw error;
    } finally {
      await session.endSession();
    }
    if (!result) throw new Error('Top-up approval transaction completed without a result.');
    return {
      replay: result.replay,
      topup: { id: String(result.topup._id), status: result.topup.status },
      ledgerEntry: {
        id: String(result.ledgerEntry._id),
        amountPaise: result.ledgerEntry.amountPaise,
      },
      wallet: { balancePaise: result.balancePaise },
      balancePaise: result.balancePaise,
    };
  }

  async retrieveTopupProof(request: Request, actor: Actor, topupId: string) {
    if (!Types.ObjectId.isValid(topupId)) throw new BadRequestException('Invalid top-up ID.');
    const topup = await this.wallets.findTopupProofForFinance(actor, new Types.ObjectId(topupId));
    if (!topup) throw new NotFoundException('Top-up request not found.');
    const object = await this.storage.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: topup.proofFileKey }),
    );
    if (!object.Body) throw new NotFoundException('Top-up proof is unavailable.');
    const bytes = Buffer.from(await object.Body.transformToByteArray());
    await this.audit.record(request, {
      action: 'wallet.topup_proof_viewed',
      entity: 'wallet_topup',
      entityId: String(topup._id),
      after: {
        partnerId: String(topup.partnerId),
        contentType: topup.proofContentType,
        sizeBytes: topup.proofSizeBytes,
      },
    });
    return {
      bytes,
      contentType: topup.proofContentType,
      sizeBytes: topup.proofSizeBytes,
    };
  }

  async rejectTopupRequest(actor: Actor, request: Request, topupId: string, body: unknown) {
    const parsed = topupRejectionSchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException('A single-line rejection reason is required.');
    if (!Types.ObjectId.isValid(topupId)) throw new BadRequestException('Invalid top-up ID.');
    const id = new Types.ObjectId(topupId);
    const session = await mongoose.startSession();
    let rejected: Awaited<ReturnType<WalletRepository['rejectPendingTopup']>> | undefined;
    try {
      await session.withTransaction(async () => {
        const current = await this.wallets.findTopupForRejection(actor, id, session);
        if (!current) throw new NotFoundException('Top-up request not found.');
        if (current.status !== 'pending')
          throw new ConflictException('Only pending top-up requests can be rejected once.');
        const contact = await this.partners.findTopupRejectionContact(
          actor,
          current.partnerId,
          session,
        );
        if (!contact?.email)
          throw new ConflictException('Top-up partner email is unavailable for rejection notice.');
        const updated = await this.wallets.rejectPendingTopup(
          actor,
          id,
          parsed.data.reason,
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'wallet.topup_rejected',
            entity: 'wallet_topup',
            entityId: String(updated._id),
            before: { status: current.status },
            after: {
              status: updated.status,
              partnerId: String(updated.partnerId),
              amountPaise: updated.amountPaise,
              reason: parsed.data.reason,
            },
          },
          session,
        );
        await this.emailOutbox.queueTopupRejection(
          actor,
          { to: contact.email, amountPaise: updated.amountPaise, reason: parsed.data.reason },
          session,
        );
        rejected = updated;
      });
    } finally {
      await session.endSession();
    }
    if (!rejected) throw new Error('Top-up rejection transaction completed without a result.');
    return {
      rejected: true,
      topup: {
        id: String(rejected._id),
        status: rejected.status,
        rejectionReason: rejected.rejectionReason,
      },
    };
  }

  async requestTopup(actor: Actor, request: Request, body: unknown, file: TopupProofFile) {
    const parsed = topupRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Top-up details are invalid.');
    const paymentDate = new Date(`${parsed.data.paymentDate}T00:00:00.000Z`);
    const referenceKey = normalizeTopupReference(parsed.data.reference);
    if (!referenceKey)
      throw new BadRequestException('Payment reference must contain letters or numbers.');
    if (
      Number.isNaN(paymentDate.getTime()) ||
      paymentDate.toISOString().slice(0, 10) !== parsed.data.paymentDate
    )
      throw new BadRequestException('Payment date is invalid.');
    const proofType = proofTypes.get(file.mimetype);
    if (!proofType || !proofType.matches(file.buffer))
      throw new BadRequestException('Only genuine PDF, JPEG, or PNG proof files are accepted.');
    if (!file.size || file.size !== file.buffer.length || file.size > maximumProofBytes)
      throw new BadRequestException('Payment proof must be 10 MiB or smaller.');
    if (actor.kind !== 'partner' || !actor.partnerId)
      throw new ForbiddenException('An active partner membership is required.');

    const wallet = await this.wallets.findWalletForTopupRequest(actor);
    if (!wallet) throw new NotFoundException('Wallet not found.');

    const proofFileKey = `wallet-topups/${actor.partnerId}/${randomUUID()}.${proofType.extension}`;
    await this.storage.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: proofFileKey,
        Body: file.buffer,
        ContentLength: file.size,
        ContentType: file.mimetype,
        Metadata: { partnerId: actor.partnerId, purpose: 'wallet-topup-proof' },
        // Deliberately omit ACL; the proof stays in the private object bucket.
      }),
    );

    const session = await mongoose.startSession();
    let created: Awaited<ReturnType<WalletRepository['createTopupRequest']>> | undefined;
    try {
      await session.withTransaction(async () => {
        const topup = await this.wallets.createTopupRequest(
          actor,
          {
            walletId: wallet._id,
            amountPaise: parsed.data.amountPaise,
            paymentDate,
            reference: parsed.data.reference,
            referenceKey,
            proofFileKey,
            proofContentType: file.mimetype as 'application/pdf' | 'image/jpeg' | 'image/png',
            proofSizeBytes: file.size,
          },
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'wallet.topup_requested',
            entity: 'wallet_topup',
            entityId: String(topup._id),
            after: {
              partnerId: actor.partnerId,
              amountPaise: parsed.data.amountPaise,
              paymentDate: parsed.data.paymentDate,
              reference: parsed.data.reference,
              proofContentType: file.mimetype,
              proofSizeBytes: file.size,
            },
          },
          session,
        );
        created = topup;
      });
    } catch (error) {
      try {
        await this.storage.send(
          new DeleteObjectCommand({ Bucket: this.bucket, Key: proofFileKey }),
        );
      } catch {
        // Preserve the persistence error; reconciliation can remove an orphaned private object.
      }
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException({
          code: 'TOPUP_REFERENCE_DUPLICATE',
          message: 'This payment reference has already been submitted.',
        });
      throw error;
    } finally {
      await session.endSession();
    }
    if (!created) throw new Error('Top-up request transaction completed without a result.');
    return { accepted: true, topup: this.toPublicTopup(created.toObject()) };
  }

  private toPublicTopup(topup: TopupRecord & { _id: Types.ObjectId }) {
    return {
      id: String(topup._id),
      partnerId: String(topup.partnerId),
      walletId: String(topup.walletId),
      amountPaise: topup.amountPaise,
      paymentDate: topup.paymentDate,
      reference: topup.reference,
      status: topup.status,
      proof: {
        contentType: topup.proofContentType,
        sizeBytes: topup.proofSizeBytes,
        visibility: 'private' as const,
      },
      createdAt: topup.createdAt,
    };
  }
}
