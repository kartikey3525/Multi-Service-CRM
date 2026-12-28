import { BadRequestException, Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { ToolsService } from './tools.service';
type R = Request & { actor?: Actor };
@Controller('v1/partner/tools')
export class ToolsController {
  constructor(private readonly service: ToolsService) {}
  @Get('clients') @RequirePermission(Permission.invoicesRead, 'partner') listClients(
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.listClients(req.actor);
  }
  @Post('clients') @RequirePermission(Permission.invoicesRead, 'partner') createClient(
    @Body() body: unknown,
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.createClient(req.actor, body);
  }
  @Get('invoices') @RequirePermission(Permission.invoicesRead, 'partner') listInvoices(
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.listInvoices(req.actor);
  }
  @Post('invoices/:clientId') @RequirePermission(Permission.invoicesRead, 'partner') createInvoice(
    @Param('clientId') clientId: string,
    @Body() body: unknown,
    @Req() req: R,
  ) {
    if (!req.actor) throw new BadRequestException('Actor identity is missing.');
    return this.service.createInvoice(req.actor, clientId, body);
  }
}
