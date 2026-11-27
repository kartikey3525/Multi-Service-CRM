import { Module } from '@nestjs/common';
import { InvoiceRepository } from './invoice.repository';
import { InvoiceNumberService } from './invoice-number.service';
import { BillingController, AdminBillingController } from './billing.controller';
import { PaymentService } from './payment.service';
import { IdentityModule } from '../identity/identity.module';
import { InvoiceLifecycleService } from './invoice-lifecycle.service';

@Module({
  imports: [IdentityModule],
  controllers: [BillingController, AdminBillingController],
  providers: [InvoiceRepository, InvoiceNumberService, InvoiceLifecycleService, PaymentService],
  exports: [InvoiceNumberService],
})
export class BillingModule {}
