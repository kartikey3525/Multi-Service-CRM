import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request, Response } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { WalletService } from './wallet.service';

type WalletRequest = Request & { actor?: Actor };

@Controller()
export class AdminWalletTopupsController {
  constructor(@Inject(WalletService) private readonly wallets: WalletService) {}

  @Get('v1/admin/wallet/topups')
  @RequirePermission(Permission.walletTopupApprove, 'admin')
  listPending(@Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.wallets.listPendingTopupsForFinance(request.actor, request.query);
  }

  @Get('v1/admin/wallet/topups/:id/proof')
  @RequirePermission(Permission.walletTopupApprove, 'admin')
  async viewProof(
    @Param('id') id: string,
    @Req() request: WalletRequest,
    @Res() response: Response,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const proof = await this.wallets.retrieveTopupProof(request, request.actor, id);
    response.set({
      'Content-Type': proof.contentType,
      'Content-Length': String(proof.sizeBytes),
      'Content-Disposition': 'attachment; filename="wallet-topup-proof"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.send(proof.bytes);
  }

  @Get('v1/admin/wallet/topups/:id')
  @RequirePermission(Permission.walletTopupApprove, 'admin')
  details(@Param('id') id: string, @Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.wallets.getTopupDetailsForFinance(request.actor, id);
  }

  @Post('v1/admin/wallet/topups/:id/approve')
  @RequirePermission(Permission.walletTopupApprove, 'admin')
  async approve(
    @Param('id') id: string,
    @Req() request: WalletRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const result = await this.wallets.approveTopupRequest(request.actor, request, id);
    response.status(result.replay ? 200 : 201);
    return result;
  }

  @Post('v1/admin/wallet/topups/:id/reject')
  @RequirePermission(Permission.walletTopupApprove, 'admin')
  reject(@Param('id') id: string, @Body() body: unknown, @Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.wallets.rejectTopupRequest(request.actor, request, id, body);
  }
}
