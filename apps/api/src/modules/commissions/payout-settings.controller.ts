import { BadRequestException, Body, Controller, Get, Put, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { PayoutAdminService } from './payout-admin.service';

type R = Request & { actor?: Actor };

@Controller('v1/admin/payouts/settings')
export class PayoutSettingsController {
  constructor(private readonly service: PayoutAdminService) {}

  @Get()
  @RequirePermission(Permission.settingsRead, 'admin')
  get(@Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.settings(req.actor);
  }

  @Put()
  @RequirePermission(Permission.settingsManage, 'admin')
  update(@Body() body: unknown, @Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.updateSettings(req.actor, req, body);
  }
}
