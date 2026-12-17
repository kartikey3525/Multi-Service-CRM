import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { scopeToActor, type Actor } from '../../common/actor';
import { CommissionEntryModel } from './commission.models';
import { PayoutBatchEntryModel, PayoutBatchModel, PayoutRequestModel } from './payout.models';

@Injectable()
export class CommissionFoundationRepository {
  private require(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.permissions.has(permission))
      throw new ForbiddenException('Commission permission is required.');
  }

  listCommissions(actor: Actor) {
    this.require(actor, Permission.commissionsRead);
    return CommissionEntryModel.find(scopeToActor(actor, {}, 'partnerId') as never)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }

  listPayoutRequests(actor: Actor) {
    this.require(actor, Permission.payoutsRead);
    return PayoutRequestModel.find(scopeToActor(actor, {}, 'partnerId') as never)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }

  listBatchEntries(actor: Actor, batchId: string) {
    this.require(actor, Permission.payoutsRead);
    return PayoutBatchEntryModel.find(scopeToActor(actor, { batchId }, 'partnerId') as never)
      .limit(100)
      .lean();
  }

  listBatches(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsRead))
      throw new ForbiddenException('Payout permission is required.');
    return PayoutBatchModel.find({} as never)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }
}
