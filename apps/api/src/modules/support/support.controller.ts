import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { SupportService } from './support.service';

type R = Request & { actor?: Actor };

@Controller('v1/partner/tickets')
export class SupportController {
  constructor(private readonly service: SupportService) {}
  @Post()
  @RequirePermission(Permission.ticketsManage, 'partner')
  create(@Body() body: unknown, @Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.create(req.actor, req, body);
  }
  @Get()
  @RequirePermission(Permission.ticketsRead, 'partner')
  list(@Query() query: Record<string, unknown>, @Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.list(req.actor, query);
  }
  @Get(':id')
  @RequirePermission(Permission.ticketsRead, 'partner')
  detail(@Param('id') id: string, @Req() req: R) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.detail(req.actor, id);
  }
}
