import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { LeadService } from './lead.service';

type LeadRequest = Request & { actor?: Actor };

@Controller('v1/partner/leads')
export class LeadController {
  constructor(@Inject(LeadService) private readonly leads: LeadService) {}

  @Get()
  @RequirePermission(Permission.leadsRead, 'partner')
  async list(
    @Req() request: LeadRequest,
    @Query('stage') stage?: string,
    @Query('search') search?: string,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const items = await this.leads.list(request.actor, stage, search);
    return { items, total: items.length };
  }

  @Post()
  @RequirePermission(Permission.leadsManage, 'partner')
  create(@Body() body: unknown, @Req() request: LeadRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.leads.create(request.actor, body);
  }

  @Post(':leadId/stage')
  @RequirePermission(Permission.leadsManage, 'partner')
  stage(@Param('leadId') leadId: string, @Body() body: unknown, @Req() request: LeadRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.leads.transition(request.actor, leadId, body);
  }

  @Patch(':leadId')
  @RequirePermission(Permission.leadsManage, 'partner')
  patch(@Param('leadId') leadId: string, @Body() body: unknown, @Req() request: LeadRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.leads.transition(request.actor, leadId, body);
  }

  @Post(':leadId/activities')
  @RequirePermission(Permission.leadsManage, 'partner')
  activity(@Param('leadId') leadId: string, @Body() body: unknown, @Req() request: LeadRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.leads.activity(request.actor, leadId, body);
  }

  @Post(':leadId/convert')
  @RequirePermission(Permission.leadsManage, 'partner')
  convert(@Param('leadId') leadId: string, @Req() request: LeadRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.leads.convert(request.actor, leadId);
  }
}
