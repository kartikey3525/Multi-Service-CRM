import { BadRequestException, Controller, Get, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { DashboardService } from './dashboard.service';

type DashboardRequest = Request & { actor?: Actor };

@Controller('v1/partner/dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}
  @Get('/widgets')
  @RequirePermission(Permission.leadsRead, 'partner')
  widgets(@Req() request: DashboardRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.widgets(request.actor);
  }
}
