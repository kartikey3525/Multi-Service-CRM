import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession, Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { PlanModel, type PlanRecord } from './models';
import type { PlanManagementInput, PlanManagementPatch } from '@franchise-crm/shared';

type PlanCatalogRow = Pick<
  PlanRecord,
  'key' | 'name' | 'tier' | 'priceMinPaise' | 'priceMaxPaise' | 'idQuota' | 'gstRateBp'
> & { _id: import('mongoose').Types.ObjectId };
type ManagedPlan = PlanRecord & { _id: Types.ObjectId };

/** Reads globally shared catalog configuration; plans are not partner-owned records. */
@Injectable()
export class PlanRepository {
  async listPlansForManagement(actor: Actor): Promise<ManagedPlan[]> {
    this.requireManagePermission(actor);
    return PlanModel.find({}).sort({ tier: 1, key: 1 }).lean<ManagedPlan[]>();
  }

  async createPlan(actor: Actor, input: PlanManagementInput, session: ClientSession) {
    this.requireManagePermission(actor);
    const [plan] = await PlanModel.create([input], { session });
    if (!plan) throw new Error('Plan creation returned no record.');
    return plan.toObject() as ManagedPlan;
  }

  async findPlanForManagement(actor: Actor, planId: string, session: ClientSession) {
    this.requireManagePermission(actor);
    return PlanModel.findById(planId).session(session).lean<ManagedPlan>();
  }

  async updatePlan(
    actor: Actor,
    planId: string,
    patch: PlanManagementPatch,
    session: ClientSession,
  ) {
    this.requireManagePermission(actor);
    return PlanModel.findByIdAndUpdate(
      planId,
      { $set: patch },
      {
        returnDocument: 'after',
        runValidators: true,
        session,
      },
    ).lean<ManagedPlan>();
  }

  async listActivePlans(actor: Actor): Promise<PlanCatalogRow[]> {
    this.requirePermission(actor);
    return PlanModel.find({ active: true })
      .select('_id key name tier priceMinPaise priceMaxPaise idQuota gstRateBp')
      .sort({ tier: 1, key: 1 })
      .lean<PlanCatalogRow[]>();
  }

  async findActivePlan(actor: Actor, planId: string): Promise<PlanCatalogRow | null> {
    this.requirePermission(actor);
    return PlanModel.findOne({ _id: planId, active: true })
      .select('_id key name tier priceMinPaise priceMaxPaise idQuota gstRateBp')
      .lean<PlanCatalogRow>();
  }

  async findActivePlanForApplication(
    actor: Actor,
    planId: string,
    session: ClientSession,
  ): Promise<PlanCatalogRow | null> {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.applicationsReview))
      throw new ForbiddenException('Permission denied.');
    return PlanModel.findOne({ _id: planId, active: true })
      .select('_id key name tier priceMinPaise priceMaxPaise idQuota gstRateBp')
      .session(session)
      .lean<PlanCatalogRow>();
  }

  private requirePermission(actor: Actor): void {
    if (!actor.permissions.has(Permission.plansRead))
      throw new ForbiddenException('Permission denied.');
  }

  private requireManagePermission(actor: Actor): void {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.plansManage))
      throw new ForbiddenException('Permission denied.');
  }
}
