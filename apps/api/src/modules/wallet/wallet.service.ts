import {
  BadRequestException,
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
import type { TopupRecord } from './models';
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
});

@Injectable()
export class WalletService {
  private readonly bucket = process.env.S3_BUCKET ?? 'crm-private-files';

  constructor(
    @Inject(WalletRepository) private readonly wallets: WalletRepository,
    @Inject(AuditService) private readonly audit: AuditService,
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
    const { page, pageSize } = parsed.data;
    const { items, total } = await this.wallets.listPendingTopupsForFinance(actor, page, pageSize);
    return {
      items: items.map((topup) => ({
        id: String(topup._id),
        partnerId: String(topup.partnerId),
        walletId: String(topup.walletId),
        amountPaise: topup.amountPaise,
        paymentDate: topup.paymentDate,
        reference: topup.reference,
        status: topup.status,
        proof: { contentType: topup.proofContentType, sizeBytes: topup.proofSizeBytes },
        createdAt: topup.createdAt,
      })),
      total,
      page,
      pageSize,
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

  async requestTopup(actor: Actor, request: Request, body: unknown, file: TopupProofFile) {
    const parsed = topupRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Top-up details are invalid.');
    const paymentDate = new Date(`${parsed.data.paymentDate}T00:00:00.000Z`);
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
