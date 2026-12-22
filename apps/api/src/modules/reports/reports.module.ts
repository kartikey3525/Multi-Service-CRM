import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { PartnerDataModule } from '../partners/partner-data.module';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';
@Module({
  imports: [IdentityModule, PartnerDataModule],
  controllers: [ReportsController],
  providers: [ReportsRepository, ReportsService],
})
export class ReportsModule {}
