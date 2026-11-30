import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { WalletReconciliationService } from './wallet-reconciliation.service';

type ReconciliationRequest = Request & { actor?: Actor };

@Controller('v1/admin/wallet/reconciliation')
export class AdminWalletReconciliationController {
  constructor(
    @Inject(WalletReconciliationService)
    private readonly reconciliation: WalletReconciliationService,
  ) {}

  @Post('run')
  @RequirePermission(Permission.walletRead, 'admin')
  run(@Req() request: ReconciliationRequest, @Body() body: unknown) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.reconciliation.run(request.actor, request, body);
  }

  @Get('alerts')
  @RequirePermission(Permission.walletRead, 'admin')
  listAlerts(@Req() request: ReconciliationRequest, @Query() query: unknown) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.reconciliation.listAlerts(request.actor, query);
  }
}
