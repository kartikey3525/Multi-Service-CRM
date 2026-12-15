import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { CustomerController } from './customer.controller';
import { CustomerRepository } from './customer.repository';
import { CustomerService } from './customer.service';
import { LeadController } from './lead.controller';
import { LeadRepository } from './lead.repository';
import { LeadService } from './lead.service';

@Module({
  imports: [IdentityModule],
  controllers: [CustomerController, LeadController],
  providers: [CustomerRepository, CustomerService, LeadRepository, LeadService],
  exports: [CustomerRepository, CustomerService, LeadRepository, LeadService],
})
export class CrmModule {}
