import { Controller, Get, Inject, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../identity/identity.decorator';
import { OrdersService } from './orders.service';

@Controller('v1/public/orders')
@Public()
export class PublicOrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Get('status')
  status(
    @Query('token') token: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    return this.orders.publicStatus(token);
  }
}
