import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { CustomerModel } from './customer.models';
import { ReminderModel } from './models';

@Injectable()
export class ReminderRepository {
  private require(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.permissions.has(permission))
      throw new ForbiddenException('Reminder permission is required.');
  }

  list(actor: Actor) {
    this.require(actor, Permission.leadsRead);
    return ReminderModel.find(scopeToActor(actor, {}, 'partnerId'))
      .sort({ dueAt: 1, _id: 1 })
      .limit(100)
      .lean();
  }

  async create(
    actor: Actor,
    customerId: string,
    input: { title: string; dueAt: Date; deliveryKey: string },
  ) {
    this.require(actor, Permission.leadsManage);
    if (!Types.ObjectId.isValid(customerId)) return null;
    const customer = await CustomerModel.findOne(
      scopeToActor(actor, { _id: customerId }, 'partnerId'),
    ).lean();
    if (!customer) return null;
    try {
      const [reminder] = await ReminderModel.create([
        { ...input, customerId: customer._id, partnerId: customer.partnerId, status: 'open' },
      ]);
      if (!reminder) throw new Error('Reminder creation failed.');
      return reminder.toObject();
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException('Delivery key already exists.');
      throw error;
    }
  }

  async complete(actor: Actor, reminderId: string) {
    this.require(actor, Permission.leadsManage);
    if (!Types.ObjectId.isValid(reminderId)) return null;
    return ReminderModel.findOneAndUpdate(
      scopeToActor(actor, { _id: reminderId, status: 'open' }, 'partnerId'),
      { $set: { status: 'completed', completedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
  }
}
