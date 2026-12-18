import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { CommissionAdminService } from './commission-admin.service';

type CommissionRequest = Request & { actor?: Actor };

@Controller('v1/admin/commissions')
export class CommissionAdminController {
  constructor(private readonly service: CommissionAdminService) {}
  @Get('rules')
  @RequirePermission(Permission.commissionsManage, 'admin')
  list(@Req() req: CommissionRequest) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.list(req.actor);
  }
  @Post('rules')
  @RequirePermission(Permission.commissionsManage, 'admin')
  create(@Body() body: unknown, @Req() req: CommissionRequest) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.create(req.actor, req, body);
  }
  @Patch('rules/:id')
  @RequirePermission(Permission.commissionsManage, 'admin')
  update(@Param('id') id: string, @Body() body: unknown, @Req() req: CommissionRequest) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.update(req.actor, req, id, body);
  }
  @Post('rules/:id/activate')
  @RequirePermission(Permission.commissionsManage, 'admin')
  activate(@Param('id') id: string, @Req() req: CommissionRequest) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.toggle(req.actor, req, id, true);
  }
  @Post('rules/:id/deactivate')
  @RequirePermission(Permission.commissionsManage, 'admin')
  deactivate(@Param('id') id: string, @Req() req: CommissionRequest) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.toggle(req.actor, req, id, false);
  }
  @Post('preview')
  @RequirePermission(Permission.commissionsRead, 'admin')
  preview(@Body() body: unknown) {
    return this.service.preview(body);
  }
}
