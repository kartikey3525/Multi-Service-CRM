import { Module } from '@nestjs/common';
import { PartnersRepository } from './partners.repository';
import { B2Repository } from './b2.repository';

@Module({
  providers: [PartnersRepository, B2Repository],
  exports: [PartnersRepository, B2Repository],
})
export class PartnerDataModule {}
