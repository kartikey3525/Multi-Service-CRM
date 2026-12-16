import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { CustomerController } from './customer.controller';
import { CustomerRepository } from './customer.repository';
import { CustomerService } from './customer.service';
import { LeadController } from './lead.controller';
import { LeadRepository } from './lead.repository';
import { LeadService } from './lead.service';
import { ReminderController } from './reminder.controller';
import { ReminderRepository } from './reminder.repository';
import { ReminderService } from './reminder.service';
import { RecurringController } from './recurring.controller';
import { RecurringRepository } from './recurring.repository';
import { RecurringService } from './recurring.service';

@Module({
  imports: [IdentityModule],
  controllers: [CustomerController, LeadController, ReminderController, RecurringController],
  providers: [
    CustomerRepository,
    CustomerService,
    LeadRepository,
    LeadService,
    ReminderRepository,
    ReminderService,
    RecurringRepository,
    RecurringService,
  ],
  exports: [
    CustomerRepository,
    CustomerService,
    LeadRepository,
    LeadService,
    ReminderRepository,
    ReminderService,
    RecurringRepository,
    RecurringService,
  ],
})
export class CrmModule {}
