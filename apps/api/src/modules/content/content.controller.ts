import { BadRequestException, Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { ContentService } from './content.service';
type R = Request & { actor?: Actor };
@Controller('v1/admin/content')
export class ContentController {
  constructor(private readonly service: ContentService) {}
  @Get() @RequirePermission(Permission.contentManage, 'admin') list(@Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.adminList(req.actor);
  }
  @Post() @RequirePermission(Permission.contentManage, 'admin') create(
    @Body() body: unknown,
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.create(req.actor, req, body);
  }
}
@Controller('v1/partner/learning')
export class PartnerContentController {
  constructor(private readonly service: ContentService) {}
  @Get('content') @RequirePermission(Permission.contentRead, 'partner') async list(@Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return { items: await this.service.published(req.actor) };
  }
}
