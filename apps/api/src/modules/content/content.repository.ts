import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { ContentModel } from './content.models';
@Injectable()
export class ContentRepository {
  private admin(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.contentManage))
      throw new ForbiddenException('Content permission is required.');
  }
  async create(actor: Actor, input: Record<string, unknown>) {
    this.admin(actor);
    const [item] = await ContentModel.create([
      { ...input, createdBy: new Types.ObjectId(actor.userId) },
    ]);
    return item?.toObject();
  }
  async adminList(actor: Actor) {
    this.admin(actor);
    return ContentModel.find({}).sort({ createdAt: -1, _id: 1 }).lean();
  }
  async published(actor: Actor) {
    if (actor.kind !== 'partner' || !actor.permissions.has(Permission.contentRead))
      throw new ForbiddenException('Content permission is required.');
    return ContentModel.find({ status: 'published', audience: { $in: ['all', 'partner'] } })
      .sort({ createdAt: -1, _id: 1 })
      .select('title body type audience createdAt')
      .lean();
  }
}
