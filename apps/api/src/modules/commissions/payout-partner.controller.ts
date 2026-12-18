import { BadRequestException, Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { PayoutPartnerService } from './payout-partner.service';

type RequestWithActor = Request & { actor?: Actor };

@Controller('v1/partner/payouts')
export class PayoutPartnerController {
  constructor(private readonly service: PayoutPartnerService) {}
  @Get()
  @RequirePermission(Permission.payoutsRead, 'partner')
  list(@Req() request: RequestWithActor, @Query() query: Record<string, unknown>) {
    if (!request.actor) throw new BadRequestException('Actor is missing.');
    return this.service.list(request.actor, query);
  }
  @Post()
  @RequirePermission(Permission.payoutsRead, 'partner')
  create(@Req() request: RequestWithActor, @Body() body: unknown) {
    if (!request.actor) throw new BadRequestException('Actor is missing.');
    return this.service.create(request.actor, body);
  }
}
