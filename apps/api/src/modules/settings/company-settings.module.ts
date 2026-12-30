import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { CompanySettingsController } from './company-settings.controller';
import { CompanySettingsRepository } from './company-settings.repository';
import { CompanySettingsService } from './company-settings.service';
@Module({
  imports: [IdentityModule],
  controllers: [CompanySettingsController],
  providers: [CompanySettingsRepository, CompanySettingsService],
  exports: [CompanySettingsRepository],
})
export class CompanySettingsModule {}
