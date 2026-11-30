import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMethodSchema, Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { EmailOutboxRepository } from '../notifications/email-outbox.repository';
import { PartnersRepository } from '../partners/partners.repository';
import { InvoiceRepository } from './invoice.repository';
import { WalletRepository } from '../wallet/wallet.repository';
import { PlanIdAllocationRepository } from './plan-id-allocation.repository';

export const paymentRecordInputSchema = z
  .object({
    amountPaise: z.number().int().safe().positive(),
    method: PaymentMethodSchema,
    reference: z.string().trim().min(1).max(120),
    paidAt: z.string().datetime(),
    proofFileKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .refine(
        (value) => !/^https?:\/\//i.test(value) && !value.startsWith('/') && !value.includes('..'),
      )
      .optional(),
  })
  .strict();

export type PaymentRecordInput = z.infer<typeof paymentRecordInputSchema>;

export function normalizePaymentReference(reference: string): string {
  return reference.trim().toUpperCase();
}

@Injectable()
export class PaymentService {
  constructor(
    @Inject(InvoiceRepository) private readonly invoices: InvoiceRepository,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PartnersRepository) private readonly partners: PartnersRepository,
    @Inject(EmailOutboxRepository) private readonly emailOutbox: EmailOutboxRepository,
    @Inject(WalletRepository) private readonly wallets: WalletRepository,
    @Inject(PlanIdAllocationRepository) private readonly planIds: PlanIdAllocationRepository,
  ) {}

  async recordPlanInvoicePayment(actor: Actor, request: Request, invoiceId: string, body: unknown) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.paymentsRecord))
      throw new ForbiddenException('Payment recording permission is required.');
    if (!mongoose.Types.ObjectId.isValid(invoiceId))
      throw new BadRequestException('Invoice ID is invalid.');

    const parsed = paymentRecordInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Payment details are invalid.');
    const input = parsed.data;
    const referenceKey = normalizePaymentReference(input.reference);
    const paidAt = new Date(input.paidAt);
    const activatedAt = new Date();
    const session = await mongoose.startSession();
    let result:
      | {
          _id: mongoose.Types.ObjectId;
          invoiceId: mongoose.Types.ObjectId;
          partnerId: mongoose.Types.ObjectId;
          amountPaise: number;
          method: string;
          reference: string;
          proofFileKey?: string;
          recordedBy: mongoose.Types.ObjectId;
          paidAt: Date;
        }
      | undefined;

    try {
      await session.withTransaction(async () => {
        const invoice = await this.invoices.findInvoice(actor, invoiceId, session);
        if (!invoice) throw new NotFoundException('Invoice not found.');
        if (invoice.kind !== 'plan')
          throw new BadRequestException('Payments in this workflow are limited to plan invoices.');
        if (invoice.status !== 'issued')
          throw new ConflictException('Only an issued invoice can be paid.');
        if (input.amountPaise !== invoice.totalPaise)
          throw new BadRequestException('Payment must equal the full invoice amount.');

        const payment = await this.invoices.createPayment(
          actor,
          {
            invoiceId: invoice._id,
            partnerId: invoice.partnerId,
            amountPaise: input.amountPaise,
            method: input.method,
            reference: input.reference,
            referenceKey,
            ...(input.proofFileKey ? { proofFileKey: input.proofFileKey } : {}),
            recordedBy: new mongoose.Types.ObjectId(actor.userId),
            paidAt,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          session,
        );
        const paidInvoice = await this.invoices.markPlanInvoicePaid(actor, invoiceId, session);
        const activation = await this.partners.activateAfterPlanPayment(
          actor,
          invoice.partnerId,
          activatedAt,
          session,
        );
        if (invoice.applicationId && invoice.planId) {
          const entitlement = await this.planIds.markAfterPlanPayment(
            actor,
            {
              partnerId: invoice.partnerId,
              applicationId: invoice.applicationId,
              invoiceId: invoice._id,
              planId: invoice.planId,
            },
            session,
          );
          await this.audit.record(
            request,
            {
              action: 'plan_ids.policy_status_updated',
              entity: 'plan_id_entitlements',
              entityId: String(entitlement.entitlement._id),
              before: entitlement.previousStatus ? { status: entitlement.previousStatus } : null,
              after: {
                status: entitlement.entitlement.status,
                quotaSnapshot: entitlement.entitlement.quotaSnapshot,
                invoiceId: String(invoice._id),
              },
            },
            session,
          );
        }
        await this.audit.record(
          request,
          {
            action: 'record_payment',
            entity: 'payments',
            entityId: String(payment._id),
            before: { invoiceId, invoiceStatus: invoice.status },
            after: {
              invoiceId,
              partnerId: String(invoice.partnerId),
              amountPaise: input.amountPaise,
              method: input.method,
              reference: input.reference,
              invoiceStatus: paidInvoice.status,
            },
          },
          session,
        );
        if (activation.activated) {
          const wallet = await this.wallets.ensureForActivatedPartner(
            actor,
            invoice.partnerId,
            session,
          );
          await this.audit.record(
            request,
            {
              action: 'wallet.initialized',
              entity: 'wallets',
              entityId: String(wallet._id),
              before: null,
              after: {
                partnerId: String(invoice.partnerId),
                balancePaise: wallet.balancePaise,
                heldPaise: wallet.heldPaise,
              },
            },
            session,
          );
          const contact = await this.partners.findActivationEmailContact(
            actor,
            invoice.partnerId,
            session,
          );
          if (!contact) throw new NotFoundException('Activated partner contact was not found.');
          const loginUrl = new URL(
            '/login',
            process.env.APP_BASE_URL ?? 'http://localhost',
          ).toString();
          await this.emailOutbox.queuePartnerWelcome(
            actor,
            { to: contact.email, partnerName: contact.businessName, loginUrl },
            session,
          );
          await this.audit.record(
            request,
            {
              action: 'partner.activated',
              entity: 'partners',
              entityId: String(invoice.partnerId),
              before: { status: 'pending_payment' },
              after: {
                status: 'active',
                activatedAt: activatedAt.toISOString(),
                invoiceId,
              },
            },
            session,
          );
        }
        const record = payment.toObject();
        delete (record as { referenceKey?: string }).referenceKey;
        result = record;
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException('Payment reference has already been recorded.');
      throw error;
    } finally {
      await session.endSession();
    }
    if (!result) throw new Error('Payment transaction completed without a payment record.');
    return result;
  }
}
