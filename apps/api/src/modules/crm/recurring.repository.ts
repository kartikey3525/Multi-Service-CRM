import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { OrderModel } from '../orders/models';
import { RecurringOfferModel } from './recurring.models';
import type { RecurringCadence } from './recurring.rules';

@Injectable()
export class RecurringRepository {
  private require(actor: Actor, permission: string) {
    if (
      actor.kind !== 'partner' ||
      actor.partnerStatus !== 'active' ||
      !actor.permissions.has(permission)
    ) {
      throw new ForbiddenException('Recurring service permission is required.');
    }
  }

  list(actor: Actor) {
    this.require(actor, Permission.leadsRead);
    return RecurringOfferModel.find(scopeToActor(actor, {}, 'partnerId'))
      .select('customerId sourceOrderId cadence nextDueAt status createdAt')
      .sort({ nextDueAt: 1, _id: 1 })
      .limit(100)
      .lean();
  }

  async create(
    actor: Actor,
    orderId: string,
    input: { cadence: RecurringCadence; nextDueAt: Date },
  ) {
    this.require(actor, Permission.leadsManage);
    if (!Types.ObjectId.isValid(orderId)) return null;
    const order = await OrderModel.findOne(
      scopeToActor(actor, { _id: orderId, status: 'completed' }, 'partnerId'),
    )
      .select('_id partnerId customerId')
      .lean();
    if (!order?.customerId) return null;
    const existing = await RecurringOfferModel.findOne(
      scopeToActor(actor, { sourceOrderId: order._id }, 'partnerId'),
    ).lean();
    if (existing) return existing;
    try {
      const [created] = await RecurringOfferModel.create([
        {
          partnerId: order.partnerId,
          customerId: order.customerId,
          sourceOrderId: order._id,
          cadence: input.cadence,
          nextDueAt: input.nextDueAt,
          status: 'offered',
        },
      ]);
      return created?.toObject() ?? null;
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      return RecurringOfferModel.findOne(
        scopeToActor(actor, { sourceOrderId: order._id }, 'partnerId'),
      ).lean();
    }
  }
}
