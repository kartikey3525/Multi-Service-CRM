import { BadRequestException, Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { NotificationService } from './notification.service';
type R = Request & { actor?: Actor };
@Controller('v1/notifications')
export class NotificationController {
  constructor(private readonly service: NotificationService) {}
  @Get() @RequirePermission(Permission.identityMe) list(
    @Query() query: Record<string, unknown>,
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.list(req.actor, query);
  }
  @Post('read') @RequirePermission(Permission.identityMe) read(
    @Body() body: { id?: string },
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.read(req.actor, req, body.id ?? 'all');
  }
  @Get('preferences') @RequirePermission(Permission.identityMe) preferences(@Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.preferences(req.actor);
  }
  @Post('preferences') @RequirePermission(Permission.identityMe) setPreference(
    @Body() body: unknown,
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.setPreference(req.actor, req, body);
  }
}
