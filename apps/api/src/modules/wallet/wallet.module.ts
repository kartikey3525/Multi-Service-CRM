import { Module } from '@nestjs/common';
import { S3Client } from '@aws-sdk/client-s3';
import { IdentityModule } from '../identity/identity.module';
import { EmailOutboxRepository } from '../notifications/email-outbox.repository';
import { PartnerDataModule } from '../partners/partner-data.module';
import { AdminLedgerController } from './admin-ledger.controller';
import { AdminWalletAdjustmentsController } from './admin-wallet-adjustments.controller';
import { AdminWalletReconciliationController } from './admin-wallet-reconciliation.controller';
import { AdminWalletTopupsController } from './admin-wallet-topups.controller';
import { LedgerRepository } from './ledger.repository';
import { LedgerService } from './ledger.service';
import { WalletController } from './wallet.controller';
import { WalletRepository } from './wallet.repository';
import { WALLET_OBJECT_STORAGE, WalletService } from './wallet.service';
import { WalletAdjustmentRepository } from './wallet-adjustment.repository';
import { WalletAdjustmentService } from './wallet-adjustment.service';
import { WalletReconciliationRepository } from './wallet-reconciliation.repository';
import { WalletReconciliationService } from './wallet-reconciliation.service';

@Module({
  imports: [IdentityModule, PartnerDataModule],
  controllers: [
    WalletController,
    AdminWalletTopupsController,
    AdminLedgerController,
    AdminWalletAdjustmentsController,
    AdminWalletReconciliationController,
  ],
  providers: [
    WalletRepository,
    LedgerRepository,
    LedgerService,
    WalletService,
    WalletAdjustmentRepository,
    WalletAdjustmentService,
    WalletReconciliationRepository,
    WalletReconciliationService,
    EmailOutboxRepository,
    {
      provide: WALLET_OBJECT_STORAGE,
      useFactory: () =>
        new S3Client({
          endpoint: process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9000',
          region: process.env.S3_REGION ?? 'us-east-1',
          forcePathStyle: true,
          credentials: {
            accessKeyId: process.env.S3_ACCESS_KEY ?? 'local-development-only',
            secretAccessKey: process.env.S3_SECRET_KEY ?? 'local-development-only',
          },
        }),
    },
  ],
  exports: [WalletRepository, WalletService, LedgerRepository, WalletReconciliationRepository],
})
export class WalletModule {}
