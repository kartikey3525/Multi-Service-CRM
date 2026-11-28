import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { InvoiceRepository } from './invoice.repository';
import { PaymentInstructionsService } from './payment-instructions.service';
import { PartnersRepository } from '../partners/partners.repository';
import { financialYearFor } from './invoice-number.service';
import type { InvoiceStatus } from './models';

export function invoiceTransitionAllowed(from: InvoiceStatus, to: InvoiceStatus): boolean {
  return (
    (from === 'draft' && (to === 'issued' || to === 'void')) || (from === 'issued' && to === 'void')
  );
}

@Injectable()
export class InvoiceLifecycleService {
  constructor(
    @Inject(InvoiceRepository) private readonly invoices: InvoiceRepository,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PaymentInstructionsService)
    private readonly paymentInstructions: PaymentInstructionsService,
    @Inject(PartnersRepository) private readonly partners: PartnersRepository,
  ) {}

  async issueDraft(actor: Actor, request: Request, invoiceId: string) {
    this.assertFinanceAdmin(actor);
    this.assertObjectId(invoiceId);
    await this.paymentInstructions.requireConfigured(actor);
    const issuedAt = new Date();
    const financialYear = financialYearFor(issuedAt);
    await this.invoices.ensureInvoiceSequence(financialYear);
    const session = await mongoose.startSession();
    let result: Record<string, unknown> | undefined;

    try {
      await session.withTransaction(async () => {
        const before = await this.findForLifecycle(actor, invoiceId, session);
        if (before.kind !== 'plan')
          throw new BadRequestException(
            'Invoice lifecycle actions currently support plan invoices only.',
          );
        if (!invoiceTransitionAllowed(before.status, 'issued'))
          throw new ConflictException(`Invoice cannot transition from ${before.status} to issued.`);
        const configuredInstructions = await this.paymentInstructions.requireConfigured(
          actor,
          session,
        );
        const contact = await this.partners.findInvoicePaymentContact(
          actor,
          before.partnerId,
          session,
        );
        if (!contact) throw new NotFoundException('Invoice partner not found.');
        const sequence = await this.invoices.incrementInvoiceSequence(financialYear, session);
        const number = `${financialYear}/${String(sequence).padStart(6, '0')}`;
        const after = await this.invoices.issueDraftInvoice(
          actor,
          invoiceId,
          number,
          financialYear,
          issuedAt,
          session,
        );
        if (!after) throw new ConflictException('Invoice is no longer a draft.');
        await this.paymentInstructions.queueForInvoice(
          actor,
          { email: contact.email, applicantName: contact.businessName },
          { number: after.number, totalPaise: after.totalPaise },
          configuredInstructions,
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'issue_invoice',
            entity: 'invoices',
            entityId: invoiceId,
            before: { status: before.status, number: before.number },
            after: { status: after.status, number: after.number },
          },
          session,
        );
        result = after as unknown as Record<string, unknown>;
      });
    } finally {
      await session.endSession();
    }
    if (!result) throw new Error('Invoice issue transaction completed without an invoice.');
    return result;
  }

  async voidInvoice(actor: Actor, request: Request, invoiceId: string) {
    this.assertFinanceAdmin(actor);
    this.assertObjectId(invoiceId);
    const session = await mongoose.startSession();
    let result: Record<string, unknown> | undefined;

    try {
      await session.withTransaction(async () => {
        const before = await this.findForLifecycle(actor, invoiceId, session);
        if (before.kind !== 'plan')
          throw new BadRequestException(
            'Invoice lifecycle actions currently support plan invoices only.',
          );
        if (!invoiceTransitionAllowed(before.status, 'void'))
          throw new ConflictException(`Invoice cannot transition from ${before.status} to void.`);
        const after = await this.invoices.voidInvoice(actor, invoiceId, session);
        if (!after) throw new ConflictException('Invoice is no longer eligible to be voided.');
        await this.audit.record(
          request,
          {
            action: 'void_invoice',
            entity: 'invoices',
            entityId: invoiceId,
            before: { status: before.status, number: before.number },
            after: { status: after.status, number: after.number },
          },
          session,
        );
        result = after as unknown as Record<string, unknown>;
      });
    } finally {
      await session.endSession();
    }
    if (!result) throw new Error('Invoice void transaction completed without an invoice.');
    return result;
  }

  private async findForLifecycle(actor: Actor, invoiceId: string, session: mongoose.ClientSession) {
    const invoice = await this.invoices.findInvoice(actor, invoiceId, session);
    if (!invoice) throw new NotFoundException('Invoice not found.');
    return invoice;
  }

  private assertFinanceAdmin(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.invoicesIssue))
      throw new ForbiddenException('Invoice lifecycle permission is required.');
  }

  private assertObjectId(invoiceId: string) {
    if (!mongoose.Types.ObjectId.isValid(invoiceId))
      throw new NotFoundException('Invoice not found.');
  }
}
