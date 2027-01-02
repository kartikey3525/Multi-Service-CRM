import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ApplicationsController } from './applications.controller';
import { AdminApplicationsController } from './admin-applications.controller';
import { ApplicationsService } from './applications.service';
import { AdminPartnersController } from './admin-partners.controller';
import { PartnerNetworkController } from './partner-network.controller';
import { PartnerDataModule } from './partner-data.module';
import { BillingModule } from '../billing/billing.module';
import { PartnerTeamController } from './partner-team.controller';

@Module({
  imports: [IdentityModule, PartnerDataModule, BillingModule],
  controllers: [
    ApplicationsController,
    AdminApplicationsController,
    AdminPartnersController,
    PartnerNetworkController,
    PartnerTeamController,
  ],
  providers: [ApplicationsService],
})
export class PartnersModule {}
