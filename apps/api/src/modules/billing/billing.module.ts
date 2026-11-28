import { Module } from '@nestjs/common';
import { InvoiceRepository } from './invoice.repository';
import { InvoiceNumberService } from './invoice-number.service';
import {
  BillingController,
  AdminBillingController,
  AdminPlanController,
} from './billing.controller';
import { PaymentService } from './payment.service';
import { IdentityModule } from '../identity/identity.module';
import { InvoiceLifecycleService } from './invoice-lifecycle.service';
import { PlanRepository } from './plan.repository';
import { PlanQuoteService } from './plan-quote.service';
import { PartnerDataModule } from '../partners/partner-data.module';
import { PlanApplicationInvoiceService } from './application-invoice.service';
import { PlanManagementService } from './plan-management.service';

@Module({
  imports: [IdentityModule, PartnerDataModule],
  controllers: [BillingController, AdminBillingController, AdminPlanController],
  providers: [
    InvoiceRepository,
    PlanRepository,
    PlanQuoteService,
    PlanManagementService,
    PlanApplicationInvoiceService,
    InvoiceNumberService,
    InvoiceLifecycleService,
    PaymentService,
  ],
  exports: [InvoiceNumberService, PlanApplicationInvoiceService],
})
export class BillingModule {}
