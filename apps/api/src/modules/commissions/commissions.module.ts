import { Module } from '@nestjs/common';
import { WalletModule } from '../wallet/wallet.module';
import { PartnerDataModule } from '../partners/partner-data.module';
import { CommissionEngineRepository } from './commission-engine.repository';
import { CommissionEngineService } from './commission-engine.service';
import { ORDER_COMPLETION_COMMISSION } from '../orders/completion-commission';
import { CommissionFoundationRepository } from './commission-foundation.repository';

@Module({
  imports: [WalletModule, PartnerDataModule],
  providers: [
    CommissionEngineRepository,
    CommissionEngineService,
    CommissionFoundationRepository,
    { provide: ORDER_COMPLETION_COMMISSION, useExisting: CommissionEngineService },
  ],
  exports: [ORDER_COMPLETION_COMMISSION, CommissionFoundationRepository],
})
export class CommissionsModule {}
