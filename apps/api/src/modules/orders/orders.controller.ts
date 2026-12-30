import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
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

  @Post(':orderId/status-link')
  @RequirePermission(Permission.ordersCreate, 'partner')
  issueStatusLink(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.issueStatusLink(request.actor, orderId);
  }

  @Post(':orderId/resume')
  @HttpCode(200)
  @RequirePermission(Permission.ordersCreate, 'partner')
  resume(@Param('orderId') orderId: string, @Body() body: unknown, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.resumeOrder(request.actor, orderId, body);
  }

  @Post(':orderId/status-link/revoke')
  @HttpCode(200)
  @RequirePermission(Permission.ordersCreate, 'partner')
  revokeStatusLink(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.revokeStatusLink(request.actor, orderId, request);
  }

  @Post('drafts/:orderId/submit')
  @HttpCode(200)
  @RequirePermission(Permission.ordersCreate, 'partner')
  submitDraft(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.submitDraft(request.actor, orderId);
  }

  @Post('drafts/:orderId/cancel')
  @HttpCode(200)
  @RequirePermission(Permission.ordersCreate, 'partner')
  cancelDraft(
    @Param('orderId') orderId: string,
    @Body() body: unknown,
    @Req() request: OrdersRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.cancelDraft(request.actor, orderId, body);
  }

  @Post('drafts/:orderId/documents')
  @RequirePermission(Permission.ordersCreate, 'partner')
  attachDocument(
    @Param('orderId') orderId: string,
    @Body() body: unknown,
    @Req() request: OrdersRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.attachPartnerDocument(request.actor, orderId, body);
  }

  @Get(':orderId/documents')
  @RequirePermission(Permission.ordersRead, 'partner')
  documents(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.listDocuments(request.actor, orderId);
  }

  @Get(':orderId')
  @RequirePermission(Permission.ordersRead, 'partner')
  detail(@Param('orderId') orderId: string, @Req() request: OrdersRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.detail(request.actor, orderId);
  }

  @Get()
  @RequirePermission(Permission.ordersRead, 'partner')
  list(
    @Req() request: OrdersRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: unknown,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.orders.list(request.actor, page, pageSize, status);
  }
}
