import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { PartnerPlanIdEntitlementsResponseSchema, Permission } from '@franchise-crm/shared';
import type { Actor } from '../../common/actor';
import { PlanIdAllocationRepository } from './plan-id-allocation.repository';
export { planIdEntitlementStatus } from './plan-id-allocation-policy';

@Injectable()
export class PlanIdAllocationService {
  constructor(
    @Inject(PlanIdAllocationRepository) private readonly entitlements: PlanIdAllocationRepository,
  ) {}

  async listForPartner(actor: Actor) {
    if (actor.kind !== 'partner' || !actor.permissions.has(Permission.invoicesRead))
      throw new ForbiddenException('Permission denied.');
    const records = await this.entitlements.listForActor(actor);
    return PartnerPlanIdEntitlementsResponseSchema.parse({
      items: records.map((record) => ({
        quotaSnapshot: record.quotaSnapshot,
        status: record.status,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
      })),
    });
  }
}
