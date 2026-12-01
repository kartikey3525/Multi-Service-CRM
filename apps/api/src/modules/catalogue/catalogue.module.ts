import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { AdminCatalogueController, CatalogueController } from './catalogue.controller';
import { CatalogueRepository } from './catalogue.repository';
import { CatalogueService } from './catalogue.service';

@Module({
  imports: [IdentityModule],
  controllers: [CatalogueController, AdminCatalogueController],
  providers: [CatalogueRepository, CatalogueService],
  exports: [CatalogueRepository, CatalogueService],
})
export class CatalogueModule {}
