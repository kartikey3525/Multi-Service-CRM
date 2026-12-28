import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { PartnerDataModule } from '../partners/partner-data.module';
import { PartnersRepository } from '../partners/partners.repository';
import { ToolsController } from './tools.controller';
import { ToolsRepository } from './tools.repository';
import { ToolsService } from './tools.service';
@Module({
  imports: [IdentityModule, PartnerDataModule],
  controllers: [ToolsController],
  providers: [ToolsRepository, ToolsService, PartnersRepository],
})
export class ToolsModule {}
