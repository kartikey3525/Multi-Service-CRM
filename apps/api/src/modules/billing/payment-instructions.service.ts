import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BillingPaymentInstructionsSchema,
  Permission,
  type BillingPaymentInstructions,
} from '@franchise-crm/shared';
import mongoose, { Types, type ClientSession } from 'mongoose';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { PaymentInstructionsRepository } from './payment-instructions.repository';

export interface InvoicePaymentContact {
  email: string;
  applicantName: string;
}

@Injectable()
export class PaymentInstructionsService {
  constructor(
    @Inject(PaymentInstructionsRepository)
    private readonly instructions: PaymentInstructionsRepository,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async get(actor: Actor) {
    this.requireFinance(actor);
    const record = await this.instructions.find(actor);
    if (!record) throw new NotFoundException('Billing payment instructions are not configured.');
    return this.expose(record);
  }

  async update(actor: Actor, request: Request, body: unknown) {
    this.requireFinance(actor);
    const parsed = BillingPaymentInstructionsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Billing payment instructions are invalid.');
    const session = await mongoose.startSession();
    let result: BillingPaymentInstructions | undefined;
    try {
      await session.withTransaction(async () => {
        const before = await this.instructions.find(actor, session);
        const after = await this.instructions.save(
          actor,
          parsed.data,
          new Types.ObjectId(actor.userId),
          session,
        );
        if (!after) throw new Error('Payment instruction settings were not saved.');
        await this.audit.record(
          request,
          {
            action: 'billing.payment_instructions.updated',
            entity: 'billing_settings',
            entityId: 'payment_instructions',
            before: before ? this.auditView(before) : null,
            after: this.auditView(after),
          },
          session,
        );
        result = this.expose(after);
      });
      if (!result) throw new Error('Payment instruction transaction completed without settings.');
      return result;
    } finally {
      await session.endSession();
    }
  }

  async requireConfigured(
    actor: Actor,
    session?: ClientSession,
  ): Promise<BillingPaymentInstructions> {
    this.requireFinance(actor);
    const record = await this.instructions.find(actor, session);
    if (!record)
      throw new BadRequestException(
        'Configure billing payment instructions before issuing invoices.',
      );
    return this.expose(record);
  }

  async queueForInvoice(
    actor: Actor,
    contact: InvoicePaymentContact,
    invoice: { number: string; totalPaise: number },
    configured: BillingPaymentInstructions,
    session: ClientSession,
  ): Promise<void> {
    this.requireFinance(actor);
    await this.instructions.enqueuePaymentInstructions(
      actor,
      contact.email,
      {
        applicantName: contact.applicantName,
        invoiceNumber: invoice.number,
        amountPaise: String(invoice.totalPaise),
        ...configured,
      },
      session,
    );
  }

  private expose(record: BillingPaymentInstructions): BillingPaymentInstructions {
    return BillingPaymentInstructionsSchema.parse({
      beneficiaryName: record.beneficiaryName,
      bankName: record.bankName,
      accountNumber: record.accountNumber,
      ifscCode: record.ifscCode,
      upiVpa: record.upiVpa,
    });
  }

  private auditView(value: BillingPaymentInstructions): Record<string, string> {
    return {
      beneficiaryName: value.beneficiaryName,
      bankName: value.bankName,
      accountLast4: value.accountNumber.slice(-4),
      ifscCode: value.ifscCode,
      upiVpa: value.upiVpa,
    };
  }

  private requireFinance(actor: Actor): void {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.invoicesIssue))
      throw new ForbiddenException('Invoice issue permission is required.');
  }
}
