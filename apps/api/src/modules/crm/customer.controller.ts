import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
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
