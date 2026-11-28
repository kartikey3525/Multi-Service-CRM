import { BadRequestException, Controller, Get, Inject, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { WalletService } from './wallet.service';

type WalletRequest = Request & { actor?: Actor };

@Controller('v1/partner/wallet')
export class WalletController {
  constructor(@Inject(WalletService) private readonly wallets: WalletService) {}

  @Get()
  @RequirePermission(Permission.walletRead, 'partner')
  async getCurrentWallet(@Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.wallets.getCurrentPartnerWallet(request.actor);
  }
}
