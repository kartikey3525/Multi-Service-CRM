import { Module } from '@nestjs/common';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { IdentityModule } from '../identity/identity.module';
import { OrdersController } from './orders.controller';
import { AdminOrdersController } from './admin-orders.controller';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

@Module({
  imports: [CatalogueModule, IdentityModule],
  controllers: [OrdersController, AdminOrdersController],
  providers: [OrdersRepository, OrdersService],
})
export class OrdersModule {}
