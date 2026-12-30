import { WalletRepository } from '../wallet/wallet.repository';
import { LedgerRepository } from '../wallet/ledger.repository';
import { InvoiceRepository } from '../billing/invoice.repository';
import { WalletReconciliationRepository } from '../wallet/wallet-reconciliation.repository';
import { AuditModel } from '../identity/models';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AdminOrderQueueResponseSchema,
  OrderCancelInputSchema,
  OrderAssignmentInputSchema,
  OrderQueryInputSchema,
  OrderResumeInputSchema,
  OrderDraftInputSchema,
  PartnerOrderListStatusSchema,
  PartnerOrderStatusLinkResponseSchema,
  PartnerOrderStatusLinkRevocationSchema,
  PartnerOrderDetailResponseSchema,
  PublicOrderStatusResponseSchema,
  validateServiceFormSubmission,
} from '@franchise-crm/shared';
import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { CatalogueRepository } from '../catalogue/catalogue.repository';
import { PartnersRepository } from '../partners/partners.repository';
import { AuditService } from '../identity/audit.service';
import { OrdersRepository } from './orders.repository';
import type { OrderRecord } from './models';
import { ORDER_COMPLETION_COMMISSION, type CompletionCommission } from './completion-commission';
import { CompanySettingsRepository } from '../settings/company-settings.repository';
import { decryptField } from '../identity/security';
import { resolveGstSnapshot } from '../billing/gst';
export { ORDER_COMPLETION_COMMISSION } from './completion-commission';

export function normalizeRejectionReason(value: unknown) {
  const raw = typeof value === 'string' ? value : '';
  return Array.from(raw)
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();
}

export function parseOrderDocumentInput(body: unknown) {
  const value = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const fileKey = typeof value.fileKey === 'string' ? value.fileKey.trim() : '';
  const contentType =
    typeof value.contentType === 'string' ? value.contentType.trim().toLowerCase() : '';
  const sizeBytes = value.sizeBytes;
  if (!fileKey || fileKey.startsWith('/') || fileKey.includes('..') || fileKey.length > 500)
    throw new BadRequestException('A private document key is required.');
  if (!/^[-a-z0-9]+\/[a-z0-9.+-]+$/.test(contentType))
    throw new BadRequestException('A valid document content type is required.');
  if (
    !Number.isSafeInteger(sizeBytes) ||
    (sizeBytes as number) < 1 ||
    (sizeBytes as number) > 25 * 1024 * 1024
  )
    throw new BadRequestException('Document size must be between 1 byte and 25 MB.');
  return { fileKey, contentType, sizeBytes: sizeBytes as number };
}

@Injectable()
export class OrdersService {
  constructor(
    @Inject(OrdersRepository) private readonly orders: OrdersRepository,
    @Inject(CatalogueRepository) private readonly catalogue: CatalogueRepository,
    @Inject(PartnersRepository) private readonly partners: PartnersRepository,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(WalletRepository) private readonly wallets: WalletRepository,
    @Inject(LedgerRepository) private readonly ledger: LedgerRepository,
    @Inject(WalletReconciliationRepository)
    private readonly reconciliation: WalletReconciliationRepository,
    @Inject(InvoiceRepository) private readonly invoices: InvoiceRepository,
    @Inject(CompanySettingsRepository) private readonly companySettings: CompanySettingsRepository,
    @Optional()
    @Inject(ORDER_COMPLETION_COMMISSION)
    private readonly commission?: CompletionCommission,
  ) {}

  async createDraft(actor: Actor, body: unknown) {
    const parsed = OrderDraftInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Order draft details are invalid.');
    if (!actor.partnerId) throw new ConflictException('An active partner is required.');
    const requestHash = createHash('sha256').update(stableJson(parsed.data)).digest('hex');
    const existing = await this.orders.findIdempotent(actor, parsed.data.idempotencyKey);
    if (existing) return this.replay(existing, requestHash);

    try {
      const session = await mongoose.startSession();
      try {
        let created: OrderRecord | undefined;
        await session.withTransaction(async () => {
          const orderable = await this.catalogue.findOrderableServiceForm(
            parsed.data.serviceId,
            parsed.data.formVersion,
            session,
          );
          if (!orderable)
            throw new ConflictException({
              code: 'SERVICE_NOT_ORDERABLE',
              message: 'The selected service and published form are not orderable.',
            });
          const validation = validateServiceFormSubmission(
            orderable.version.fields,
            parsed.data.answers,
          );
          if (!validation.success)
            throw new BadRequestException({
              code: 'ORDER_FORM_INVALID',
              errors: validation.errors,
            });
          created = await this.orders.createDraft(
            actor,
            {
              partnerId: new mongoose.Types.ObjectId(actor.partnerId),
              idempotencyKey: parsed.data.idempotencyKey,
              requestHash,
              serviceId: new mongoose.Types.ObjectId(parsed.data.serviceId),
              serviceSnapshot: {
                key: orderable.service.key,
                name: orderable.service.name,
                category: orderable.service.category,
              },
              customer: {
                name: parsed.data.customer.name,
                ...(parsed.data.customer.mobile ? { mobile: parsed.data.customer.mobile } : {}),
                ...(parsed.data.customer.email ? { email: parsed.data.customer.email } : {}),
              },
              ...(parsed.data.customer.customerId
                ? { customerId: new mongoose.Types.ObjectId(parsed.data.customer.customerId) }
                : {}),
              formSnapshot: {
                version: orderable.version.version,
                fields: orderable.version.fields,
                answers: parsed.data.answers,
              },
              pricingRevision: orderable.pricing.revision,
              totalPaise: null,
              status: 'draft',
              createdBy: new mongoose.Types.ObjectId(actor.userId),
            },
            session,
          );
          await this.orders.appendDraftCreatedEvent(actor, created, session);
        });
        if (!created) throw new Error('Order transaction returned no draft.');
        return { statusCode: 201, order: serializeOrder(created) };
      } finally {
        await session.endSession();
      }
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const replay = await this.orders.findIdempotent(actor, parsed.data.idempotencyKey);
      if (!replay) throw error;
      return this.replay(replay, requestHash);
    }
  }

  async attachPartnerDocument(actor: Actor, orderId: string, body: unknown) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const input = parseOrderDocumentInput(body);
    const session = await mongoose.startSession();
    try {
      let document;
      await session.withTransaction(async () => {
        document = await this.orders.attachPartnerDocument(
          actor,
          new mongoose.Types.ObjectId(orderId),
          input,
          session,
        );
        if (!document) throw new NotFoundException('Order not found.');
      });
      return {
        id: String(document!._id),
        contentType: document!.contentType,
        sizeBytes: document!.sizeBytes,
        visibility: 'private' as const,
        status: document!.status,
      };
    } finally {
      await session.endSession();
    }
  }

  async listDocuments(actor: Actor, orderId: string) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const session = await mongoose.startSession();
    try {
      const order = await this.orders.findPartnerOrderForRead(
        actor,
        new mongoose.Types.ObjectId(orderId),
      );
      if (!order) throw new NotFoundException('Order not found.');
      const docs = await this.orders.listOrderDocuments(actor, order, session);
      return docs.map((doc) => ({
        id: String(doc._id),
        contentType: doc.contentType,
        sizeBytes: doc.sizeBytes,
        visibility: 'private' as const,
        status: doc.status,
        createdAt: new Date(doc.createdAt).toISOString(),
      }));
    } finally {
      await session.endSession();
    }
  }

  async attachAdminDocument(actor: Actor, orderId: string, body: unknown) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const input = parseOrderDocumentInput(body);
    const session = await mongoose.startSession();
    try {
      let document;
      await session.withTransaction(async () => {
        document = await this.orders.attachOutputDocument(
          actor,
          new mongoose.Types.ObjectId(orderId),
          input,
          session,
        );
        if (!document) throw new NotFoundException('Order not found.');
      });
      return {
        id: String(document!._id),
        contentType: document!.contentType,
        sizeBytes: document!.sizeBytes,
        visibility: 'private' as const,
        status: document!.status,
      };
    } finally {
      await session.endSession();
    }
  }

  async list(actor: Actor, pageValue?: string, pageSizeValue?: string, statusValue?: unknown) {
    const { page, pageSize } = parsePage(pageValue, pageSizeValue);
    const status = PartnerOrderListStatusSchema.optional().safeParse(statusValue);
    if (!status.success) throw new BadRequestException('Invalid order status.');
    const result = await this.orders.listForPartner(actor, page, pageSize, status.data);
    return { items: result.items.map(serializeOrder), total: result.total, page, pageSize };
  }

  async listForAdmin(actor: Actor, pageValue?: string, pageSizeValue?: string) {
    const { page, pageSize } = parsePage(pageValue, pageSizeValue);
    const result = await this.orders.listForAdmin(actor, page, pageSize);
    const partnerSummaries = await this.partners.listOrderQueueSummaries(
      actor,
      result.items.map((order) => order.partnerId),
    );
    const partnersById = new Map(
      partnerSummaries.map((partner) => [
        String(partner._id),
        { code: partner.code, businessName: partner.businessName },
      ]),
    );
    return AdminOrderQueueResponseSchema.parse({
      items: result.items.map((order) => ({
        _id: String(order._id),
        orderNumber: String(order._id),
        partnerId: String(order.partnerId),
        partner: partnersById.get(String(order.partnerId)) ?? null,
        customerName: order.customer.name,
        serviceId: String(order.serviceId),
        serviceName: order.serviceSnapshot.name,
        status: order.status,
        totalPaise: order.totalPaise,
        createdAt: new Date(order.createdAt).toISOString(),
        updatedAt: new Date(order.updatedAt).toISOString(),
      })),
      total: result.total,
      page,
      pageSize,
    });
  }

  async detailForAdmin(actor: Actor, orderId: string) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const order = await this.orders.findAdminOrderForRead(
      actor,
      new mongoose.Types.ObjectId(orderId),
    );
    if (!order) throw new NotFoundException('Order not found.');
    const events = await this.orders.listEventsForAdminOrder(actor, order);
    return PartnerOrderDetailResponseSchema.parse({
      order: {
        id: String(order._id),
        status: order.status,
        serviceSnapshot: {
          key: order.serviceSnapshot.key,
          name: order.serviceSnapshot.name,
          category: order.serviceSnapshot.category,
        },
        customer: {
          name: order.customer.name,
          ...(order.customer.email ? { email: order.customer.email } : {}),
          ...(order.customer.mobile ? { mobile: order.customer.mobile } : {}),
        },
        formSnapshot: {
          version: order.formSnapshot.version,
          fields: order.formSnapshot.fields,
          answers: order.formSnapshot.answers,
        },
        totalPaise: order.totalPaise,
        createdAt: new Date(order.createdAt).toISOString(),
      },
      events: events.map((event) => ({
        event: event.event,
        ...(event.reason && event.event !== 'order_rejected' ? { reason: event.reason } : {}),
        createdAt: new Date(event.createdAt).toISOString(),
      })),
    });
  }

  async detail(actor: Actor, orderId: string) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const order = await this.orders.findPartnerOrderForRead(
      actor,
      new mongoose.Types.ObjectId(orderId),
    );
    if (!order) throw new NotFoundException('Order not found.');
    const events = await this.orders.listEventsForPartnerOrder(actor, order);
    return PartnerOrderDetailResponseSchema.parse({
      order: {
        id: String(order._id),
        status: order.status,
        serviceSnapshot: {
          key: order.serviceSnapshot.key,
          name: order.serviceSnapshot.name,
          category: order.serviceSnapshot.category,
        },
        customer: {
          name: order.customer.name,
          ...(order.customer.email ? { email: order.customer.email } : {}),
          ...(order.customer.mobile ? { mobile: order.customer.mobile } : {}),
        },
        formSnapshot: {
          version: order.formSnapshot.version,
          fields: order.formSnapshot.fields,
          answers: order.formSnapshot.answers,
        },
        totalPaise: order.totalPaise,
        createdAt: new Date(order.createdAt).toISOString(),
      },
      events: events.map((event) => ({
        event: event.event,
        ...(event.reason && event.event !== 'order_rejected' ? { reason: event.reason } : {}),
        createdAt: new Date(event.createdAt).toISOString(),
      })),
    });
  }

  async submitDraft(actor: Actor, orderId: string) {
    // The reviewed rollout allows isolated tests only until holds can be unwound.
    if (process.env.NODE_ENV !== 'test' || !mongoose.connection.name?.startsWith('crm_test_'))
      throw new ConflictException('Order submission is unavailable.');
    if (actor.kind !== 'partner' || actor.partnerStatus !== 'active' || !actor.partnerId)
      throw new ForbiddenException('An active partner is required.');

    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const order = await this.orders.findPartnerOrder(actor, orderId, session);
          if (!order || String(order.partnerId) !== actor.partnerId)
            throw new NotFoundException('Order not found.');
          if (order.status === 'submitted') return serializeOrder(order);
          if (order.status !== 'draft')
            throw new ConflictException('Only draft orders can be submitted.');

          const orderable = await this.catalogue.findOrderableServiceForm(
            String(order.serviceId),
            order.formSnapshot.version,
            session,
          );
          const amountPaise = orderable?.pricing.pricePaise;
          if (
            !orderable ||
            typeof amountPaise !== 'number' ||
            !Number.isSafeInteger(amountPaise) ||
            amountPaise <= 0
          )
            throw new ConflictException(
              'The approved service price or exact form version is unavailable.',
            );

          const company = await this.companySettings.getForOrder();
          const recipient = await this.partners.findOrderRecipientTaxIdentity(
            actor,
            order.partnerId,
            session,
          );
          const encryptionKey = process.env.FIELD_ENCRYPTION_KEY;
          const recipientGstin = recipient?.gstinEnc
            ? encryptionKey
              ? decryptField(recipient.gstinEnc, encryptionKey)
              : undefined
            : undefined;
          let taxSnapshot;
          try {
            taxSnapshot = resolveGstSnapshot(
              amountPaise,
              orderable.pricing.gstRateBps,
              company?.gstin,
              recipientGstin,
              recipient?.state,
            );
          } catch (error) {
            throw new ConflictException({
              code: 'ORDER_GST_DETAILS_REQUIRED',
              message: error instanceof Error ? error.message : 'Valid GST details are required.',
            });
          }
          const wallet = await this.wallets.reserveForOrder(
            actor,
            order.partnerId,
            taxSnapshot.totalPaise,
            session,
          );
          if (!wallet)
            throw new ConflictException({
              code: 'ORDER_INSUFFICIENT_BALANCE',
              message: 'The wallet has insufficient available balance.',
            });
          const submitted = await this.orders.submitDraft(
            actor,
            order,
            wallet._id,
            taxSnapshot.totalPaise,
            taxSnapshot,
            orderable.pricing.revision,
            session,
          );
          return serializeOrder(submitted);
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } finally {
      await session.endSession();
    }
  }

  async startOrder(actor: Actor, orderId: string) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const order = await this.orders.startOrder(
            actor,
            new mongoose.Types.ObjectId(orderId),
            session,
          );
          if (!order) throw new NotFoundException('Order not found.');
          return {
            id: String(order._id),
            status: order.status,
            slaStartedAt: order.slaStartedAt?.toISOString(),
          };
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } finally {
      await session.endSession();
    }
  }

  async queryOrder(actor: Actor, orderId: string, body: unknown) {
    const parsed = OrderQueryInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Order query details are invalid.');
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const order = await this.orders.queryOrder(
            actor,
            new mongoose.Types.ObjectId(orderId),
            parsed.data.reason,
            new Date(parsed.data.dueAt),
            session,
          );
          if (!order) throw new NotFoundException('Order not found.');
          return {
            id: String(order._id),
            status: order.status,
            queryReason: order.queryReason,
            queryDueAt: order.queryDueAt?.toISOString(),
            queryAt: order.queryAt?.toISOString(),
            slaPausedAt: order.slaPausedAt?.toISOString(),
            slaStartedAt: order.slaStartedAt?.toISOString(),
          };
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } finally {
      await session.endSession();
    }
  }

  async resumeOrder(actor: Actor, orderId: string, body: unknown) {
    const parsed = OrderResumeInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Order resume details are invalid.');
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const order = await this.orders.resumeOrder(
            actor,
            new mongoose.Types.ObjectId(orderId),
            parsed.data.reason,
            session,
          );
          if (!order) throw new NotFoundException('Order not found.');
          return {
            id: String(order._id),
            status: order.status,
            queryDueAt: order.queryDueAt?.toISOString(),
            slaStartedAt: order.slaStartedAt?.toISOString(),
            slaPausedAt: order.slaPausedAt?.toISOString(),
            slaResumedAt: order.slaResumedAt?.toISOString(),
          };
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } finally {
      await session.endSession();
    }
  }

  async completeOrder(actor: Actor, orderId: string, body: unknown) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const documentIds =
      body &&
      typeof body === 'object' &&
      Array.isArray((body as { documentIds?: unknown }).documentIds)
        ? (body as { documentIds: unknown[] }).documentIds.filter(
            (id): id is string => typeof id === 'string',
          )
        : [];
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const order = await this.orders.findCompletionOrder(
            actor,
            new mongoose.Types.ObjectId(orderId),
            session,
          );
          if (!order) throw new NotFoundException('Order not found.');
          const docs = await this.orders.listCompletedOutputDocuments(actor, order, session);
          if (
            !docs.length ||
            (documentIds.length && !docs.some((doc) => documentIds.includes(String(doc._id))))
          )
            throw new ConflictException('A private completed output document is required.');
          if (order.status === 'completed')
            return {
              id: String(order._id),
              status: order.status,
              completedAt: order.completedAt?.toISOString(),
            };
          if (order.status !== 'in_process')
            throw new ConflictException('Only in-process orders can be completed.');
          if (!this.commission)
            throw new ServiceUnavailableException({
              code: 'ORDER_COMMISSION_UNAVAILABLE',
              message: 'Order completion is temporarily unavailable.',
            });
          const hold = await this.orders.findActiveHold(actor, order, session);
          if (!hold) throw new ConflictException('Active order hold not found.');
          const amountPaise = hold.amountPaise;
          const commissionBasePaise = order.taxablePaise ?? amountPaise;
          await this.commission.creditForCompletion(
            actor,
            order,
            commissionBasePaise,
            session,
            hold.walletId,
          );
          const wallet = await this.wallets.settleOrderHold(
            actor,
            hold.partnerId,
            hold.walletId,
            amountPaise,
            session,
          );
          await this.ledger.appendOrderDebit(
            actor,
            {
              partnerId: hold.partnerId,
              walletId: hold.walletId,
              type: 'debit',
              amountPaise,
              balanceAfterPaise: wallet.balancePaise,
              referenceType: 'order',
              referenceId: order._id,
              idempotencyKey: `order-completion:${order._id.toHexString()}`,
              description: `Order ${order._id.toHexString()} completed`,
              createdBy: new mongoose.Types.ObjectId(actor.userId),
            },
            session,
          );
          await this.invoices.createOrderInvoice(
            actor,
            {
              orderId: order._id,
              partnerId: order.partnerId,
              amountPaise,
              description: order.serviceSnapshot.name,
              ...(typeof order.taxablePaise !== 'number' || typeof order.gstRateBp !== 'number'
                ? {}
                : {
                    taxablePaise: order.taxablePaise,
                    gstRateBp: order.gstRateBp,
                    taxPaise: order.taxPaise ?? 0,
                    cgstPaise: order.cgstPaise ?? 0,
                    sgstPaise: order.sgstPaise ?? 0,
                    igstPaise: order.igstPaise ?? 0,
                    supplierStateCode: order.supplierStateCode,
                    recipientStateCode: order.recipientStateCode,
                    taxType: order.taxType,
                  }),
            },
            session,
          );
          await this.orders.settleHold(actor, order, session);
          const completed = await this.orders.markCompleted(actor, order, session);
          if (!completed) throw new Error('Order completion update failed.');
          await this.orders.appendCompletionEvent(actor, completed, session);
          await AuditModel.create(
            [
              {
                actorUserId: new mongoose.Types.ObjectId(actor.userId),
                action: 'order.completed',
                entity: 'orders',
                entityId: String(completed._id),
                after: { status: 'completed', amountPaise },
                createdAt: new Date(),
              },
            ],
            { session },
          );
          return {
            id: String(completed._id),
            status: completed.status,
            completedAt: completed.completedAt?.toISOString(),
          };
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } finally {
      await session.endSession();
    }
  }

  async rejectOrder(actor: Actor, orderId: string, body: unknown) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const reason = normalizeRejectionReason(
      body && typeof body === 'object' ? (body as { reason?: unknown }).reason : undefined,
    );
    if (reason.length < 1 || reason.length > 500)
      throw new BadRequestException({
        code: 'ORDER_REJECTION_REASON_REQUIRED',
        message: 'A rejection reason is required.',
      });
    const session = await mongoose.startSession();
    let mismatchMeta:
      | {
          partnerId: mongoose.Types.ObjectId;
          walletId: mongoose.Types.ObjectId;
          orderId: mongoose.Types.ObjectId;
        }
      | undefined;
    try {
      try {
        return await session.withTransaction(
          async () => {
            const id = new mongoose.Types.ObjectId(orderId);
            const order = await this.orders.findCompletionOrder(actor, id, session);
            if (!order) throw new NotFoundException('Order not found.');
            mismatchMeta = {
              partnerId: order.partnerId,
              walletId: new mongoose.Types.ObjectId(),
              orderId: order._id,
            };
            if (order.status === 'rejected') return { id: String(order._id), status: order.status };
            if (!order.assignedTo || String(order.assignedTo) !== actor.userId)
              throw new NotFoundException('Order not found.');
            const hold = await this.orders.findActiveHold(actor, order, session);
            if (!hold)
              throw new ConflictException({
                code: 'ORDER_HOLD_MISMATCH',
                message: 'Active order hold not found.',
              });
            mismatchMeta.walletId = hold.walletId;
            const released = await this.orders.releaseHold(actor, order, hold as never, session);
            if (!released)
              throw new ConflictException({
                code: 'ORDER_HOLD_MISMATCH',
                message: 'Active order hold does not match order.',
              });
            const wallet = await this.wallets.releaseOrderHold(
              actor,
              hold.partnerId,
              hold.walletId,
              hold.amountPaise,
              session,
            );
            await this.ledger.appendOrderHoldRelease(
              actor,
              {
                partnerId: hold.partnerId,
                walletId: hold.walletId,
                type: 'order_hold_release',
                amountPaise: hold.amountPaise,
                balanceAfterPaise: wallet.balancePaise,
                referenceType: 'order',
                referenceId: order._id,
                idempotencyKey: `order-rejection:${order._id.toHexString()}`,
                description: `Order ${order._id.toHexString()} hold released`,
                createdBy: new mongoose.Types.ObjectId(actor.userId),
              },
              session,
            );
            const rejected = await this.orders.rejectOrder(actor, order, reason, session);
            if (!rejected)
              throw new ConflictException('Order is no longer eligible for rejection.');
            await AuditModel.create(
              [
                {
                  actorUserId: new mongoose.Types.ObjectId(actor.userId),
                  action: 'order.rejected',
                  entity: 'orders',
                  entityId: String(order._id),
                  after: { status: 'rejected', amountPaise: hold.amountPaise },
                  createdAt: new Date(),
                },
              ],
              { session },
            );
            return { id: String(rejected._id), status: rejected.status };
          },
          { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
        );
      } catch (error) {
        if (
          error instanceof ConflictException &&
          JSON.stringify(error.getResponse()).includes('ORDER_HOLD_MISMATCH')
        ) {
          if (mismatchMeta) await this.reconciliation.flagOrderHoldMismatch(actor, mismatchMeta);
        }
        throw error;
      }
    } finally {
      await session.endSession();
    }
  }

  async assignOrder(actor: Actor, orderId: string, body: unknown) {
    const parsed = OrderAssignmentInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Order assignment details are invalid.');
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const order = await this.orders.assignOrder(
            actor,
            new mongoose.Types.ObjectId(orderId),
            new mongoose.Types.ObjectId(parsed.data.processorId),
            parsed.data.reason,
            session,
          );
          if (!order) throw new NotFoundException('Order not found.');
          return {
            id: String(order._id),
            status: order.status,
            assignedTo: String(order.assignedTo),
            slaStartedAt: order.slaStartedAt?.toISOString(),
          };
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } finally {
      await session.endSession();
    }
  }

  async cancelDraft(actor: Actor, orderId: string, body: unknown) {
    const parsed = OrderCancelInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Order cancellation details are invalid.');
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');

    const session = await mongoose.startSession();
    try {
      let cancelled: OrderRecord | undefined;
      await session.withTransaction(async () => {
        const order = await this.orders.findPartnerOrder(actor, orderId, session);
        if (!order) throw new NotFoundException('Order not found.');
        if (order.status === 'cancelled') {
          cancelled = order;
          return;
        }
        if (order.status !== 'draft')
          throw new ConflictException('Only draft orders can be cancelled.');

        const updated = await this.orders.cancelDraft(
          actor,
          new mongoose.Types.ObjectId(orderId),
          session,
        );
        if (!updated) {
          const latest = await this.orders.findPartnerOrder(actor, orderId, session);
          if (latest?.status === 'cancelled') {
            cancelled = latest;
            return;
          }
          throw new ConflictException('Order is no longer an open draft.');
        }
        await this.orders.appendDraftCancelledEvent(actor, updated, parsed.data.reason, session);
        cancelled = updated;
      });
      if (!cancelled) throw new Error('Order cancellation transaction returned no order.');
      return serializeOrder(cancelled);
    } finally {
      await session.endSession();
    }
  }

  async issueStatusLink(actor: Actor, orderId: string) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found.');
    const session = await mongoose.startSession();
    try {
      let response: { token: string; expiresAt: Date } | undefined;
      await session.withTransaction(async () => {
        const order = await this.orders.findPartnerOrder(actor, orderId, session);
        if (!order) throw new NotFoundException('Order not found.');
        if (order.status !== 'draft' && order.status !== 'cancelled')
          throw new ConflictException('A status link is available only for saved requests.');

        const token = randomBytes(32).toString('base64url');
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        await this.orders.revokeActiveStatusLinks(actor, order, now, session);
        await this.orders.createStatusLink(
          actor,
          order,
          createHash('sha256').update(token).digest('hex'),
          expiresAt,
          session,
        );
        await this.orders.appendStatusLinkIssuedEvent(actor, order, session);
        response = { token, expiresAt };
      });
      if (!response) throw new Error('Order status link transaction returned no link.');
      return PartnerOrderStatusLinkResponseSchema.parse({
        token: response.token,
        expiresAt: response.expiresAt.toISOString(),
      });
    } finally {
      await session.endSession();
    }
  }

  async revokeStatusLink(actor: Actor, orderId: string, request: Request) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const order = await this.orders.findPartnerOrder(actor, orderId, session);
        if (!order) throw new NotFoundException('Order not found.');
        const result = await this.orders.revokeActiveStatusLinks(actor, order, new Date(), session);
        if (result.modifiedCount > 0) {
          await this.audit.record(
            request,
            {
              action: 'orders.status_link_revoked',
              entity: 'orders',
              entityId: String(order._id),
            },
            session,
          );
        }
      });
      return PartnerOrderStatusLinkRevocationSchema.parse({ status: 'revoked' });
    } finally {
      await session.endSession();
    }
  }

  async publicStatus(token: unknown) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new NotFoundException('Status link not found.');
    const link = await this.orders.findStatusLinkByTokenHash(
      createHash('sha256').update(token).digest('hex'),
      new Date(),
    );
    if (!link) throw new NotFoundException('Status link not found.');
    const order = await this.orders.findOrderForStatusLink(link);
    if (!order) throw new NotFoundException('Status link not found.');
    const events = await this.orders.listEventsForStatusLink(link);
    return PublicOrderStatusResponseSchema.parse({
      orderNumber: String(order._id).slice(-8).toUpperCase(),
      status: order.status,
      serviceName: order.serviceSnapshot.name,
      updatedAt: new Date(order.updatedAt).toISOString(),
      events: events
        .filter((event) => event.event !== 'status_link_issued')
        .map((event) => ({
          status:
            event.event === 'draft_cancelled'
              ? 'cancelled'
              : event.event === 'draft_submitted'
                ? 'submitted'
                : event.event === 'order_assigned'
                  ? 'assigned'
                  : event.event === 'order_started'
                    ? 'in_process'
                    : event.event === 'order_query'
                      ? 'query'
                      : event.event === 'order_resumed'
                        ? 'in_process'
                        : event.event === 'order_rejected'
                          ? 'rejected'
                          : 'draft',
          date: new Date(event.createdAt).toISOString(),
          note:
            event.event === 'draft_cancelled'
              ? 'Request cancelled'
              : event.event === 'draft_submitted'
                ? 'Request submitted'
                : event.event === 'order_assigned'
                  ? 'Request assigned'
                  : event.event === 'order_started'
                    ? 'Work started'
                    : event.event === 'order_query'
                      ? (event.reason ?? 'More information requested')
                      : event.event === 'order_resumed'
                        ? (event.reason ?? 'Partner replied')
                        : event.event === 'order_rejected'
                          ? 'Request rejected'
                          : 'Request saved',
        })),
    });
  }

  private replay(order: OrderRecord, requestHash: string) {
    if (order.requestHash !== requestHash)
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'This idempotency key has already been used for a different order draft.',
      });
    return { statusCode: 200, order: serializeOrder(order) };
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function parsePage(pageValue?: string, pageSizeValue?: string) {
  const page = pageValue === undefined ? 1 : Number(pageValue);
  const pageSize = pageSizeValue === undefined ? 25 : Number(pageSizeValue);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    throw new BadRequestException('Page must be positive and pageSize must be between 1 and 100.');
  return { page, pageSize };
}

function serializeOrder(order: OrderRecord) {
  return {
    id: String(order._id),
    service: order.serviceSnapshot,
    customer: order.customer,
    formSnapshot: order.formSnapshot,
    pricingRevision: order.pricingRevision,
    totalPaise: order.totalPaise,
    status: order.status,
    ...(order.queryReason ? { queryReason: order.queryReason } : {}),
    ...(order.queryDueAt ? { queryDueAt: new Date(order.queryDueAt).toISOString() } : {}),
    ...(order.queryAt ? { queryAt: new Date(order.queryAt).toISOString() } : {}),
    ...(order.slaPausedAt ? { slaPausedAt: new Date(order.slaPausedAt).toISOString() } : {}),
    ...(order.slaResumedAt ? { slaResumedAt: new Date(order.slaResumedAt).toISOString() } : {}),
    createdAt: new Date(order.createdAt).toISOString(),
  };
}

function isDuplicateKey(error: unknown): error is { code: number } {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 11000);
}
