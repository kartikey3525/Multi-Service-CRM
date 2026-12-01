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
  Put,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { Public, RequirePermission } from '../identity/identity.decorator';
import { CatalogueService } from './catalogue.service';

type CatalogueRequest = Request & { actor?: Actor };

@Controller('v1')
export class CatalogueController {
  constructor(@Inject(CatalogueService) private readonly catalogue: CatalogueService) {}

  @Get('services')
  @Public()
  listServices(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.catalogue.publicServices(page, pageSize);
  }

  @Get('services/categories')
  @Public()
  listCategories(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.catalogue.categories(page, pageSize);
  }

  @Get('services/:serviceId/form')
  @RequirePermission(Permission.servicesRead, 'partner')
  publishedForm(@Param('serviceId') serviceId: string, @Req() request: CatalogueRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.partnerForm(request.actor, serviceId);
  }
}

@Controller('v1/admin')
export class AdminCatalogueController {
  constructor(@Inject(CatalogueService) private readonly catalogue: CatalogueService) {}

  @Get('services')
  @RequirePermission(Permission.servicesManage, 'admin')
  listServices(
    @Req() request: CatalogueRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.adminServices(request.actor, page, pageSize);
  }

  @Post('services')
  @RequirePermission(Permission.servicesManage, 'admin')
  createService(@Body() body: unknown, @Req() request: CatalogueRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.createService(request.actor, request, body);
  }

  @Patch('services/:serviceId')
  @RequirePermission(Permission.servicesManage, 'admin')
  updateService(
    @Param('serviceId') serviceId: string,
    @Body() body: unknown,
    @Req() request: CatalogueRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.updateService(request.actor, request, serviceId, body);
  }

  @Get('forms')
  @RequirePermission(Permission.servicesRead, 'admin')
  listForms(
    @Req() request: CatalogueRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.adminForms(request.actor, page, pageSize);
  }

  @Get('forms/:serviceId')
  @RequirePermission(Permission.servicesRead, 'admin')
  getForm(@Param('serviceId') serviceId: string, @Req() request: CatalogueRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.adminForm(request.actor, serviceId);
  }

  @Put('forms/:serviceId')
  @RequirePermission(Permission.servicesManage, 'admin')
  saveForm(
    @Param('serviceId') serviceId: string,
    @Body() body: unknown,
    @Req() request: CatalogueRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.saveForm(request.actor, request, serviceId, body);
  }
}
