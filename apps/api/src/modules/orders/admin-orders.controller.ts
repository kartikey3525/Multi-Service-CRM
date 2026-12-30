import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
  Get,
  Inject,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { OrdersService } from './orders.service';

type OrdersRequest = Request & { actor?: Actor };

@Controller('v1/admin/orders')
export class AdminOrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Post(':orderId/start')
  @HttpCode(200)
  @RequirePermission(Permission.ordersProcess, 'admin')
  start(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.startOrder(request.actor, orderId);
  }

  @Post(':orderId/query')
  @HttpCode(200)
  @RequirePermission(Permission.ordersProcess, 'admin')
  query(@Param('orderId') orderId: string, @Body() body: unknown, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.queryOrder(request.actor, orderId, body);
  }

  @Post(':orderId/complete')
  @HttpCode(200)
  @RequirePermission(Permission.ordersProcess, 'admin')
  complete(
    @Param('orderId') orderId: string,
    @Body() body: unknown,
    @Req() request: OrdersRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.completeOrder(request.actor, orderId, body);
  }

  @Post(':orderId/reject')
  @HttpCode(200)
  @RequirePermission(Permission.ordersProcess, 'admin')
  reject(@Param('orderId') orderId: string, @Body() body: unknown, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.rejectOrder(request.actor, orderId, body);
  }

  @Post(':orderId/assign')
  @HttpCode(200)
  @RequirePermission(Permission.ordersProcess, 'admin')
  assign(@Param('orderId') orderId: string, @Body() body: unknown, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.assignOrder(request.actor, orderId, body);
  }

  @Post(':orderId/documents')
  @RequirePermission(Permission.ordersProcess, 'admin')
  attachDocument(
    @Param('orderId') orderId: string,
    @Body() body: unknown,
    @Req() request: OrdersRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.attachAdminDocument(request.actor, orderId, body);
  }

  @Get(':orderId/documents')
  @RequirePermission(Permission.ordersRead, 'admin')
  documents(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.listDocuments(request.actor, orderId);
  }

  @Get()
  @RequirePermission(Permission.ordersRead, 'admin')
  list(
    @Req() request: OrdersRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.listForAdmin(request.actor, page, pageSize);
  }

  @Get(':orderId')
  @RequirePermission(Permission.ordersRead, 'admin')
  detail(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.detailForAdmin(request.actor, orderId);
  }
}
