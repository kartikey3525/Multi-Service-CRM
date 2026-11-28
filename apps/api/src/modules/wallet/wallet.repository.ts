import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { WalletModel } from './models';

function requirePermission(actor: Actor, permission: string) {
  if (!actor.permissions.has(permission))
    throw new ForbiddenException('Wallet access is not permitted.');
}

function SCOPE_BYPASS(actor: Actor, permission: string, filter: Record<string, unknown>) {
  if (actor.kind !== 'admin' || !actor.permissions.has(Permission.paymentsRecord))
    throw new ForbiddenException('Payment recording permission is required to provision a wallet.');
  if (permission !== Permission.paymentsRecord)
    throw new ForbiddenException('Wallet provisioning requires payments.record.');
  return filter;
}

@Injectable()
export class WalletRepository {
  async findForActor(actor: Actor, partnerId: string) {
    requirePermission(actor, Permission.walletRead);
    return WalletModel.findOne(scopeToActor(actor, { partnerId }, 'partnerId')).lean();
  }

  async ensureForActivatedPartner(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    return WalletModel.findOneAndUpdate(
      SCOPE_BYPASS(
        actor,
        Permission.paymentsRecord,
        scopeToActor(actor, { partnerId }, 'partnerId'),
      ),
      {
        $setOnInsert: {
          partnerId,
          balancePaise: 0,
          heldPaise: 0,
          currency: 'INR',
          status: 'active',
        },
      },
      { upsert: true, returnDocument: 'after', session, setDefaultsOnInsert: true },
    );
  }
}
