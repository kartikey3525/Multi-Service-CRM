import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import type { Actor } from '../../common/actor';
import { PlanModel, type PlanRecord } from './models';

type PlanCatalogRow = Pick<
  PlanRecord,
  'key' | 'name' | 'tier' | 'priceMinPaise' | 'priceMaxPaise' | 'idQuota' | 'gstRateBp'
> & { _id: import('mongoose').Types.ObjectId };

/** Reads globally shared catalog configuration; plans are not partner-owned records. */
@Injectable()
export class PlanRepository {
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
}
