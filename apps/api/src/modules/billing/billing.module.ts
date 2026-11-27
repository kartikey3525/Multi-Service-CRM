import { Module } from '@nestjs/common';
import { InvoiceRepository } from './invoice.repository';
import { InvoiceNumberService } from './invoice-number.service';
import { BillingController, AdminBillingController } from './billing.controller';
import { PaymentService } from './payment.service';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [IdentityModule],
  controllers: [BillingController, AdminBillingController],
  providers: [InvoiceRepository, InvoiceNumberService, PaymentService],
  exports: [InvoiceNumberService],
})
export class BillingModule {}
