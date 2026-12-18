import { Controller, Get, Query, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { CommissionPartnerService } from './commission-partner.service';

type RequestWithActor = Request & { actor?: Actor };

@Controller('v1/partner/commissions')
export class CommissionPartnerController {
  constructor(private readonly service: CommissionPartnerService) {}

  @Get()
  @RequirePermission(Permission.commissionsRead, 'partner')
  own(@Req() request: RequestWithActor, @Query() query: Record<string, unknown>) {
    return this.service.own(request.actor as Actor, query);
  }

  @Get('downline')
  @RequirePermission(Permission.commissionsRead, 'partner')
  downline(@Req() request: RequestWithActor, @Query() query: Record<string, unknown>) {
    return this.service.downline(request.actor as Actor, query);
  }
}
