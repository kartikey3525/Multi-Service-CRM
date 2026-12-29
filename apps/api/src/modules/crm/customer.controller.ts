import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Res,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Response } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { CustomerService } from './customer.service';

type CustomerRequest = Request & { actor?: Actor };

@Controller('v1/partner/customers')
export class CustomerController {
  constructor(@Inject(CustomerService) private readonly customers: CustomerService) {}

  @Get()
  @RequirePermission(Permission.customersRead, 'partner')
  list(@Req() request: CustomerRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.customers.list(request.actor).then((items) => ({ items, total: items.length }));
  }

  @Get('csv/export')
  @RequirePermission(Permission.customersRead, 'partner')
  async exportCsv(@Req() request: CustomerRequest, @Res({ passthrough: true }) response: Response) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const result = await this.customers.exportCsv(request.actor, request);
    response.type('text/csv');
    response.setHeader('content-disposition', 'attachment; filename="customers.csv"');
    return result.csv;
  }

  @Post('csv/import')
  @RequirePermission(Permission.customersManage, 'partner')
  async importCsv(@Body() body: unknown, @Req() request: CustomerRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const csv =
      typeof body === 'object' && body !== null && 'csv' in body
        ? (body as { csv: unknown }).csv
        : body;
    if (typeof csv !== 'string') throw new BadRequestException('CSV content is required.');
    return this.customers.importCsv(request.actor, request, csv);
  }

  @Post()
  @RequirePermission(Permission.customersManage, 'partner')
  create(@Body() body: unknown, @Req() request: CustomerRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.customers.create(request.actor, body);
  }

  @Get(':customerId')
  @RequirePermission(Permission.customersRead, 'partner')
  detail(@Param('customerId') customerId: string, @Req() request: CustomerRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.customers.detail(request.actor, customerId);
  }

  @Post(':customerId/businesses')
  @RequirePermission(Permission.customersManage, 'partner')
  business(
    @Param('customerId') customerId: string,
    @Body() body: unknown,
    @Req() request: CustomerRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.customers.addBusiness(request.actor, customerId, body);
  }

  @Post(':customerId/notes')
  @RequirePermission(Permission.customersManage, 'partner')
  note(
    @Param('customerId') customerId: string,
    @Body() body: unknown,
    @Req() request: CustomerRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.customers.addNote(request.actor, customerId, body);
  }
}
