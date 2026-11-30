import { BadRequestException, Controller, Get, Inject, Req } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { LedgerService } from './ledger.service';

type WalletRequest = Request & { actor?: Actor };

@Controller('v1/admin/ledger')
export class AdminLedgerController {
  constructor(@Inject(LedgerService) private readonly ledger: LedgerService) {}

  @Get()
  @RequirePermission(Permission.walletRead, 'admin')
  list(@Req() request: WalletRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.ledger.listForFinance(request.actor, request.query);
  }
}
