import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request, Response } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { OrdersService } from './orders.service';

type OrdersRequest = Request & { actor?: Actor };

@Controller('v1/partner/orders')
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Post('drafts')
  @RequirePermission(Permission.ordersCreate, 'partner')
  async createDraft(
    @Body() body: unknown,
    @Req() request: OrdersRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const result = await this.orders.createDraft(request.actor, body);
    response.status(result.statusCode);
    return result.order;
  }

  @Get()
  @RequirePermission(Permission.ordersRead, 'partner')
  list(
    @Req() request: OrdersRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.list(request.actor, page, pageSize);
  }
}
