import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Actor } from '../../common/actor';
import { WalletRepository } from './wallet.repository';

@Injectable()
export class WalletService {
  constructor(@Inject(WalletRepository) private readonly wallets: WalletRepository) {}

  async getCurrentPartnerWallet(actor: Actor) {
    if (actor.kind !== 'partner' || !actor.partnerId)
      throw new ForbiddenException('An active partner membership is required.');
    const wallet = await this.wallets.findForActor(actor, actor.partnerId);
    if (!wallet) throw new NotFoundException('Wallet not found.');
    return { wallet };
  }
}
