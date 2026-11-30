import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request, Response } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { WalletAdjustmentService } from './wallet-adjustment.service';

type WalletAdjustmentRequest = Request & { actor?: Actor };

@Controller()
export class AdminWalletAdjustmentsController {
  constructor(
    @Inject(WalletAdjustmentService) private readonly adjustments: WalletAdjustmentService,
  ) {}

  @Get('v1/admin/wallet/adjustments/targets')
  @RequirePermission(Permission.walletAdjust, 'admin')
  listTargets(@Req() request: WalletAdjustmentRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.adjustments.listTargets(request.actor);
  }

  @Get('v1/admin/wallet/adjustments')
  @RequirePermission(Permission.walletAdjust, 'admin')
  list(@Req() request: WalletAdjustmentRequest, @Query() query: unknown) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.adjustments.list(request.actor, query);
  }

  @Post('v1/admin/wallet/adjustments')
  @RequirePermission(Permission.walletAdjust, 'admin')
  create(@Req() request: WalletAdjustmentRequest, @Body() body: unknown) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.adjustments.create(request.actor, request, body);
  }

  @Post('v1/admin/wallet/adjustments/:id/approve')
  @RequirePermission(Permission.walletAdjust, 'admin')
  async approve(
    @Param('id') id: string,
    @Req() request: WalletAdjustmentRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const result = await this.adjustments.approve(request.actor, request, id);
    response.status(result.replay ? 200 : 201);
    return result;
  }

  @Post('v1/admin/wallet/adjustments/:id/reject')
  @RequirePermission(Permission.walletAdjust, 'admin')
  async reject(
    @Param('id') id: string,
    @Req() request: WalletAdjustmentRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const result = await this.adjustments.reject(request.actor, request, id, body);
    response.status(201);
    return result;
  }
}
