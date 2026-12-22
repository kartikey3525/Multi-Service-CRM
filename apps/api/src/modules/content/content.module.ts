import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ContentController, PartnerContentController } from './content.controller';
import { ContentRepository } from './content.repository';
import { ContentService } from './content.service';
@Module({
  imports: [IdentityModule],
  controllers: [ContentController, PartnerContentController],
  providers: [ContentRepository, ContentService],
})
export class ContentModule {}
