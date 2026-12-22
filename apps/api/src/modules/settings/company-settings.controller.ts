import { BadRequestException, Body, Controller, Get, Put, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { CompanySettingsService } from './company-settings.service';
type R = Request & { actor?: Actor };
@Controller('v1/admin/settings/company')
export class CompanySettingsController {
  constructor(private readonly service: CompanySettingsService) {}
  @Get() @RequirePermission(Permission.settingsRead, 'admin') get(@Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.get(req.actor);
  }
  @Put() @RequirePermission(Permission.settingsManage, 'admin') put(
    @Body() body: unknown,
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.put(req.actor, req, body);
  }
}
