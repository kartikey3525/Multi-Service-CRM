import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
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

  @Get('services/review')
  @RequirePermission(Permission.servicesManage, 'admin')
  needsReview(
    @Req() request: CatalogueRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.needsReviewReport(request.actor, page, pageSize);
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

  @Get('services/:serviceId/pricing')
  @RequirePermission(Permission.servicesRead, 'admin')
  pricing(@Param('serviceId') serviceId: string, @Req() request: CatalogueRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.servicePricing(request.actor, serviceId);
  }

  @Put('services/:serviceId/pricing')
  @RequirePermission(Permission.servicesManage, 'admin')
  savePricing(
    @Param('serviceId') serviceId: string,
    @Body() body: unknown,
    @Req() request: CatalogueRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.saveServicePricing(request.actor, request, serviceId, body);
  }

  @Post('services/:serviceId/pricing/approve')
  @HttpCode(200)
  @RequirePermission(Permission.settingsManage, 'admin')
  approvePricing(@Param('serviceId') serviceId: string, @Req() request: CatalogueRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.approveServicePricing(request.actor, request, serviceId);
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

  @Post('services/:serviceId/forms/:version/approve')
  @HttpCode(200)
  @RequirePermission(Permission.settingsManage, 'admin')
  approveForm(
    @Param('serviceId') serviceId: string,
    @Param('version') version: string,
    @Req() request: CatalogueRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.catalogue.approveFormVersion(request.actor, request, serviceId, version);
  }
}
