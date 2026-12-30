import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { WalletService, type TopupProofFile } from './wallet.service';
import { LedgerService } from './ledger.service';

type WalletRequest = Request & { actor?: Actor };

@Controller('v1/partner/wallet')
export class WalletController {
  constructor(
    @Inject(WalletService) private readonly wallets: WalletService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
  ) {}

  @Get()
  @RequirePermission(Permission.walletRead, 'partner')
  async getCurrentWallet(@Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.wallets.getCurrentPartnerWallet(request.actor);
  }

  @Get('topups')
  @RequirePermission(Permission.walletRead, 'partner')
  async listTopupRequests(@Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.wallets.listTopupRequests(request.actor);
  }

  @Get('ledger')
  @RequirePermission(Permission.walletRead, 'partner')
  listLedger(@Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.ledger.listForPartner(request.actor, request.query);
  }

  @Post('topups')
  @RequirePermission(Permission.walletTopupRequest, 'partner')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async requestTopup(
    @UploadedFile() file: TopupProofFile | undefined,
    @Req() request: WalletRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    if (!file) throw new BadRequestException('Choose a private PDF, JPEG, or PNG proof file.');
    return this.wallets.requestTopup(request.actor, request, request.body, file);
  }
}
