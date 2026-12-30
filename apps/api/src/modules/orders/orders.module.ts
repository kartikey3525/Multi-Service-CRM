import { WalletModule } from '../wallet/wallet.module';
import { BillingModule } from '../billing/billing.module';
import { CommissionsModule } from '../commissions/commissions.module';
import { CompanySettingsModule } from '../settings/company-settings.module';
import { Module } from '@nestjs/common';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { IdentityModule } from '../identity/identity.module';
import { PartnerDataModule } from '../partners/partner-data.module';
import { OrdersController } from './orders.controller';
import { AdminOrdersController } from './admin-orders.controller';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';
import { PublicOrdersController } from './public-orders.controller';

@Module({
  imports: [
    CatalogueModule,
    IdentityModule,
    PartnerDataModule,
    WalletModule,
    BillingModule,
    CommissionsModule,
    CompanySettingsModule,
  ],
  controllers: [OrdersController, AdminOrdersController, PublicOrdersController],
  providers: [OrdersRepository, OrdersService],
})
export class OrdersModule {}
