import { Module } from '@nestjs/common';
import { InvoiceRepository } from './invoice.repository';
import { InvoiceNumberService } from './invoice-number.service';
import {
  BillingController,
  AdminBillingController,
  AdminPlanController,
  AdminBillingInstructionsController,
} from './billing.controller';
import { PaymentService } from './payment.service';
import { IdentityModule } from '../identity/identity.module';
import { InvoiceLifecycleService } from './invoice-lifecycle.service';
import { PlanRepository } from './plan.repository';
import { PlanQuoteService } from './plan-quote.service';
import { PartnerDataModule } from '../partners/partner-data.module';
import { PlanApplicationInvoiceService } from './application-invoice.service';
import { PlanManagementService } from './plan-management.service';
import { PaymentInstructionsRepository } from './payment-instructions.repository';
import { PaymentInstructionsService } from './payment-instructions.service';
import { EmailOutboxRepository } from '../notifications/email-outbox.repository';
import { WalletModule } from '../wallet/wallet.module';
import { PlanIdAllocationRepository } from './plan-id-allocation.repository';
import { PlanIdAllocationService } from './plan-id-allocation.service';

@Module({
  imports: [IdentityModule, PartnerDataModule, WalletModule],
  controllers: [
    BillingController,
    AdminBillingController,
    AdminPlanController,
    AdminBillingInstructionsController,
  ],
  providers: [
    InvoiceRepository,
    PlanRepository,
    PlanQuoteService,
    PlanManagementService,
    PaymentInstructionsRepository,
    PaymentInstructionsService,
    PlanIdAllocationRepository,
    PlanIdAllocationService,
    PlanApplicationInvoiceService,
    InvoiceNumberService,
    InvoiceLifecycleService,
    PaymentService,
    EmailOutboxRepository,
  ],
  exports: [InvoiceNumberService, PlanApplicationInvoiceService, InvoiceRepository],
})
export class BillingModule {}
