import { BadRequestException, Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { RecurringService } from './recurring.service';

type RecurringRequest = Request & { actor?: Actor };

@Controller('v1/partner')
export class RecurringController {
  constructor(private readonly service: RecurringService) {}
  @Get('/recurring-offers')
  @RequirePermission(Permission.leadsRead, 'partner')
  async list(@Req() request: RecurringRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const items = await this.service.list(request.actor);
    return { items, total: items.length };
  }
  @Post('/orders/:orderId/recurring-offer')
  @RequirePermission(Permission.leadsManage, 'partner')
  create(
    @Param('orderId') orderId: string,
    @Body() body: unknown,
    @Req() request: RecurringRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.create(request.actor, orderId, body);
  }
}
