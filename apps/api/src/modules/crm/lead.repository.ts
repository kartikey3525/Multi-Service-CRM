import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import mongoose, { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { ActivityModel, LeadModel, type LeadStage } from './models';
import { canTransitionLead } from './lead.transitions';
import { CustomerModel } from './customer.models';
import { canConvertLead } from './lead.conversion';

@Injectable()
export class LeadRepository {
  private require(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.permissions.has(permission))
      throw new ForbiddenException('Lead permission is required.');
  }

  list(actor: Actor, filter: { stage?: LeadStage; search?: string }) {
    this.require(actor, Permission.leadsRead);
    const query: Record<string, unknown> = {};
    if (filter.stage) query.stage = filter.stage;
    if (filter.search)
      query.$or = [
        { name: { $regex: filter.search, $options: 'i' } },
        { businessName: { $regex: filter.search, $options: 'i' } },
        { mobile: { $regex: filter.search, $options: 'i' } },
      ];
    return LeadModel.find(scopeToActor(actor, query, 'partnerId'))
      .sort({ updatedAt: -1, _id: -1 })
      .limit(100)
      .lean();
  }

  async create(
    actor: Actor,
    input: { name: string; businessName: string; mobile: string; email?: string; source: string },
  ) {
    this.require(actor, Permission.leadsManage);
    if (!actor.partnerId) throw new ForbiddenException('Partner membership is missing.');
    const [lead] = await LeadModel.create([
      {
        ...input,
        partnerId: new Types.ObjectId(actor.partnerId),
        ownerUserId: new Types.ObjectId(actor.userId),
        stage: 'new',
      },
    ]);
    if (!lead) throw new Error('Lead creation failed.');
    return lead.toObject();
  }

  async transition(actor: Actor, leadId: string, to: LeadStage) {
    this.require(actor, Permission.leadsManage);
    if (!Types.ObjectId.isValid(leadId)) return null;
    const current = await LeadModel.findOne(
      scopeToActor(actor, { _id: leadId }, 'partnerId'),
    ).lean();
    if (!current) return null;
    if (!canTransitionLead(current.stage, to))
      throw new ConflictException('Lead stage transition is not allowed.');
    const updated = await LeadModel.findOneAndUpdate(
      scopeToActor(actor, { _id: leadId, stage: current.stage }, 'partnerId'),
      { $set: { stage: to } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw new ConflictException('Lead changed before this transition completed.');
    await ActivityModel.create([
      {
        partnerId: updated.partnerId,
        leadId: updated._id,
        type: 'status_change',
        body: to,
        actorUserId: new Types.ObjectId(actor.userId),
        occurredAt: new Date(),
      },
    ]);
    return updated;
  }

  async addActivity(
    actor: Actor,
    leadId: string,
    input: { type: 'note' | 'call' | 'email' | 'meeting'; body: string },
  ) {
    this.require(actor, Permission.leadsManage);
    const lead = Types.ObjectId.isValid(leadId)
      ? await LeadModel.findOne(scopeToActor(actor, { _id: leadId }, 'partnerId')).lean()
      : null;
    if (!lead) return null;
    const [activity] = await ActivityModel.create([
      {
        ...input,
        partnerId: lead.partnerId,
        leadId: lead._id,
        actorUserId: new Types.ObjectId(actor.userId),
        occurredAt: new Date(),
      },
    ]);
    if (!activity) throw new Error('Activity creation failed.');
    return activity.toObject();
  }

  async convert(actor: Actor, leadId: string) {
    this.require(actor, Permission.leadsManage);
    if (!Types.ObjectId.isValid(leadId)) return null;
    const session = await mongoose.startSession();
    try {
      let converted: unknown;
      try {
        await session.withTransaction(async () => {
          const lead = await LeadModel.findOne(scopeToActor(actor, { _id: leadId }, 'partnerId'))
            .session(session)
            .lean();
          if (!lead) return;
          if (!canConvertLead(lead.stage))
            throw new ConflictException('Only won leads can be converted.');
          const existing = await CustomerModel.findOne(
            scopeToActor(actor, { sourceLeadId: lead._id }, 'partnerId'),
          )
            .session(session)
            .lean();
          if (existing) {
            converted = existing;
            return;
          }
          const [customer] = await CustomerModel.create(
            [
              {
                partnerId: lead.partnerId,
                sourceLeadId: lead._id,
                fullName: lead.name,
                mobile: lead.mobile,
                ...(lead.email ? { email: lead.email } : {}),
                consent: Boolean(lead.consentAt),
              },
            ],
            { session },
          );
          if (!customer) throw new Error('Customer conversion failed.');
          await LeadModel.updateOne(
            scopeToActor(
              actor,
              { _id: lead._id, stage: 'won', customerId: { $exists: false } },
              'partnerId',
            ),
            { $set: { customerId: customer._id } },
            { session },
          );
          converted = customer.toObject();
        });
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        converted = await CustomerModel.findOne(
          scopeToActor(actor, { sourceLeadId: new Types.ObjectId(leadId) }, 'partnerId'),
        ).lean();
      }
      return converted ?? null;
    } finally {
      await session.endSession();
    }
  }
}
