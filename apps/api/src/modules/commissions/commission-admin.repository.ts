import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import { type Actor } from '../../common/actor';
import { CommissionRuleModel, type CommissionRuleRecord } from './commission.models';

@Injectable()
export class CommissionAdminRepository {
  private require(actor: Actor) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.commissionsManage))
      throw new ForbiddenException('Commission management permission is required.');
  }

  async list(actor: Actor) {
    this.require(actor);
    return CommissionRuleModel.find({})
      .sort({ priority: -1, effectiveFrom: -1, _id: 1 })
      .limit(200)
      .lean();
  }

  private async ensureNoOverlap(input: Partial<CommissionRuleRecord>, excludeId?: string) {
    const filter: Record<string, unknown> = {
      priority: input.priority,
      active: true,
      effectiveFrom: { $lt: input.effectiveTo ?? new Date('9999-12-31') },
      $or: [{ effectiveTo: { $exists: false } }, { effectiveTo: { $gt: input.effectiveFrom } }],
    };
    for (const key of ['serviceId', 'planId', 'partnerId', 'tier'])
      filter[key] = input[key as keyof CommissionRuleRecord] ?? null;
    if (excludeId && Types.ObjectId.isValid(excludeId))
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    if (await CommissionRuleModel.exists(filter))
      throw new ConflictException('Overlapping rule already exists.');
  }

  async create(actor: Actor, input: Omit<CommissionRuleRecord, '_id' | 'createdAt' | 'updatedAt'>) {
    this.require(actor);
    await this.ensureNoOverlap(input);
    const [created] = await CommissionRuleModel.create([input]);
    return created?.toObject();
  }

  async update(actor: Actor, id: string, input: Partial<CommissionRuleRecord>) {
    this.require(actor);
    if (!Types.ObjectId.isValid(id)) return null;
    const before = await CommissionRuleModel.findById(id).lean();
    if (!before) return null;
    const next = { ...before, ...input };
    await this.ensureNoOverlap(next, id);
    return CommissionRuleModel.findOneAndUpdate(
      { _id: id },
      { $set: input },
      { returnDocument: 'after' },
    ).lean();
  }
}
