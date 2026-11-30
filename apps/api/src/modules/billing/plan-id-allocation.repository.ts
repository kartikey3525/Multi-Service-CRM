import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession, Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { scopeToActor } from '../../common/actor';
import {
  PlanIdEntitlementModel,
  type PlanIdEntitlementRecord,
  type PlanIdEntitlementStatus,
} from './plan-id-allocation.models';
import { planIdEntitlementStatus } from './plan-id-allocation-policy';

export interface PlanIdEntitlementInput {
  partnerId: Types.ObjectId;
  applicationId?: Types.ObjectId;
  invoiceId: Types.ObjectId;
  planId: Types.ObjectId;
  quotaSnapshot: number | null;
  status: PlanIdEntitlementStatus;
}

export interface PlanIdPaymentStatusResult {
  entitlement: PlanIdEntitlementRecord;
  previousStatus: PlanIdEntitlementStatus | null;
}

@Injectable()
export class PlanIdAllocationRepository {
  async createForApplication(
    actor: Actor,
    input: PlanIdEntitlementInput,
    session: ClientSession,
  ): Promise<void> {
    this.requireAdminPermission(actor, Permission.applicationsReview);
    await PlanIdEntitlementModel.create(
      [{ ...input, createdAt: new Date(), updatedAt: new Date() }],
      { session },
    );
  }

  async markAfterPlanPayment(
    actor: Actor,
    input: Omit<PlanIdEntitlementInput, 'quotaSnapshot' | 'status'> & {
      quotaSnapshot?: number | null;
    },
    session: ClientSession,
  ): Promise<PlanIdPaymentStatusResult> {
    this.requireAdminPermission(actor, Permission.paymentsRecord);
    const existing = await PlanIdEntitlementModel.findOne(
      scopeToActor(actor, { invoiceId: input.invoiceId, partnerId: input.partnerId }, 'partnerId'),
    )
      .session(session)
      .lean();
    const quotaSnapshot = existing ? existing.quotaSnapshot : (input.quotaSnapshot ?? null);
    const status = planIdEntitlementStatus(quotaSnapshot, true);
    if (existing) {
      const updated = await PlanIdEntitlementModel.findOneAndUpdate(
        scopeToActor(
          actor,
          { _id: existing._id, invoiceId: input.invoiceId, partnerId: input.partnerId },
          'partnerId',
        ),
        { $set: { status, updatedAt: new Date() } },
        { session, returnDocument: 'after', runValidators: true },
      ).lean<PlanIdEntitlementRecord>();
      if (!updated) throw new Error('Plan ID entitlement disappeared during payment.');
      return { entitlement: updated, previousStatus: existing.status };
    }

    const [created] = await PlanIdEntitlementModel.create(
      [
        {
          ...input,
          quotaSnapshot,
          status,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      { session },
    );
    if (!created) throw new Error('Plan ID entitlement insert returned no record.');
    return { entitlement: created.toObject() as PlanIdEntitlementRecord, previousStatus: null };
  }

  listForActor(actor: Actor) {
    this.requirePartnerPermission(actor, Permission.invoicesRead);
    return PlanIdEntitlementModel.find(scopeToActor(actor, {}, 'partnerId'))
      .select('invoiceId planId quotaSnapshot status createdAt updatedAt')
      .sort({ createdAt: -1, _id: 1 })
      .limit(100)
      .lean<PlanIdEntitlementRecord[]>();
  }

  private requireAdminPermission(actor: Actor, permission: string): void {
    if (actor.kind !== 'admin' || !actor.permissions.has(permission))
      throw new ForbiddenException('Permission denied.');
  }

  private requirePartnerPermission(actor: Actor, permission: string): void {
    if (actor.kind !== 'partner' || !actor.permissions.has(permission))
      throw new ForbiddenException('Permission denied.');
  }
}
