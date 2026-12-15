import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { ReminderService } from './reminder.service';

type ReminderRequest = Request & { actor?: Actor };

@Controller('v1/partner/reminders')
export class ReminderController {
  constructor(@Inject(ReminderService) private readonly reminders: ReminderService) {}

  @Get()
  @RequirePermission(Permission.leadsRead, 'partner')
  async list(@Req() request: ReminderRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const items = await this.reminders.list(request.actor);
    return { items, total: items.length };
  }

  @Post('/customers/:customerId')
  @RequirePermission(Permission.leadsManage, 'partner')
  create(
    @Param('customerId') customerId: string,
    @Body() body: unknown,
    @Req() request: ReminderRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.reminders.create(request.actor, customerId, body);
  }

  @Patch(':reminderId/complete')
  @RequirePermission(Permission.leadsManage, 'partner')
  complete(@Param('reminderId') reminderId: string, @Req() request: ReminderRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.reminders.complete(request.actor, reminderId);
  }
}
