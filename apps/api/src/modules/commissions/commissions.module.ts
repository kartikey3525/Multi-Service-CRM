import { Module } from '@nestjs/common';
import { WalletModule } from '../wallet/wallet.module';
import { PartnerDataModule } from '../partners/partner-data.module';
import { CommissionEngineRepository } from './commission-engine.repository';
import { CommissionEngineService } from './commission-engine.service';
import { ORDER_COMPLETION_COMMISSION } from '../orders/completion-commission';

@Module({
  imports: [WalletModule, PartnerDataModule],
  providers: [
    CommissionEngineRepository,
    CommissionEngineService,
    { provide: ORDER_COMPLETION_COMMISSION, useExisting: CommissionEngineService },
  ],
  exports: [ORDER_COMPLETION_COMMISSION],
})
export class CommissionsModule {}
