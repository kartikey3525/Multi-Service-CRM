import { Module } from '@nestjs/common';
import { WalletModule } from '../wallet/wallet.module';
import { PartnerDataModule } from '../partners/partner-data.module';
import { IdentityModule } from '../identity/identity.module';
import { CommissionEngineRepository } from './commission-engine.repository';
import { CommissionEngineService } from './commission-engine.service';
import { ORDER_COMPLETION_COMMISSION } from '../orders/completion-commission';
import { CommissionFoundationRepository } from './commission-foundation.repository';
import { CommissionAdminController } from './commission-admin.controller';
import { CommissionAdminRepository } from './commission-admin.repository';
import { CommissionAdminService } from './commission-admin.service';
import { CommissionPartnerController } from './commission-partner.controller';
import { CommissionPartnerService } from './commission-partner.service';
import { PayoutPartnerController } from './payout-partner.controller';
import { PayoutPartnerService } from './payout-partner.service';
import { PayoutAdminController } from './payout-admin.controller';
import { PayoutAdminService } from './payout-admin.service';
import { PayoutAdminRepository } from './payout-admin.repository';
import { PayoutSettingsController } from './payout-settings.controller';

@Module({
  imports: [WalletModule, PartnerDataModule, IdentityModule],
  controllers: [
    CommissionAdminController,
    CommissionPartnerController,
    PayoutPartnerController,
    PayoutAdminController,
    PayoutSettingsController,
  ],
  providers: [
    CommissionEngineRepository,
    CommissionEngineService,
    CommissionFoundationRepository,
    CommissionAdminRepository,
    CommissionAdminService,
    CommissionPartnerService,
    PayoutPartnerService,
    PayoutAdminRepository,
    PayoutAdminService,
    { provide: ORDER_COMPLETION_COMMISSION, useExisting: CommissionEngineService },
  ],
  exports: [ORDER_COMPLETION_COMMISSION, CommissionFoundationRepository, CommissionAdminService],
})
export class CommissionsModule {}
