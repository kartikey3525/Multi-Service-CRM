import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { NotificationModel, NotificationPreferenceModel } from './notification.models';
import { notificationTypes, type NotificationType } from './notification.rules';

@Injectable()
export class NotificationRepository {
  private require(actor: Actor) {
    if (
      actor.kind !== 'partner' ||
      !actor.partnerId ||
      !actor.permissions.has(Permission.identityMe)
    )
      throw new ForbiddenException('Notification access is required.');
  }
  async list(actor: Actor, page: number, pageSize: number) {
    this.require(actor);
    const filter = scopeToActor(actor, {}, 'partnerId');
    const [items, total, unread] = await Promise.all([
      NotificationModel.find(filter as never)
        .sort({ createdAt: -1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      NotificationModel.countDocuments(filter as never),
      NotificationModel.countDocuments({ ...filter, readAt: { $exists: false } } as never),
    ]);
    return { items, total, unread, page, pageSize };
  }
  async markRead(actor: Actor, id: string, session?: ClientSession) {
    this.require(actor);
    const filter = scopeToActor(
      actor,
      { ...(id === 'all' ? {} : { _id: new Types.ObjectId(id) }), readAt: { $exists: false } },
      'partnerId',
    );
    const options = session ? { session } : {};
    const result = await NotificationModel.updateMany(
      filter as never,
      { $set: { readAt: new Date() } },
      options,
    );
    return result.modifiedCount;
  }
  async preference(
    actor: Actor,
    type: NotificationType,
    emailEnabled: boolean,
    session?: ClientSession,
  ) {
    this.require(actor);
    const filter = { partnerId: new Types.ObjectId(actor.partnerId), type } as never;
    const options = session ? { upsert: true, new: true, session } : { upsert: true, new: true };
    return NotificationPreferenceModel.findOneAndUpdate(
      filter,
      { $set: { emailEnabled, updatedAt: new Date() } },
      options,
    ).lean();
  }
  async preferences(actor: Actor) {
    this.require(actor);
    return NotificationPreferenceModel.find({
      partnerId: new Types.ObjectId(actor.partnerId),
      type: { $in: notificationTypes },
    })
      .sort({ type: 1 })
      .lean();
  }
}
