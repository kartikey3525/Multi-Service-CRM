import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Permission,
  PlanManagementInputSchema,
  PlanManagementPatchSchema,
  PlanManagementRecordSchema,
} from '@franchise-crm/shared';
import mongoose from 'mongoose';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { PlanRepository } from './plan.repository';

@Injectable()
export class PlanManagementService {
  constructor(
    @Inject(PlanRepository) private readonly plans: PlanRepository,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(actor: Actor) {
    this.requireManagePermission(actor);
    return (await this.plans.listPlansForManagement(actor)).map((plan) => toManagementRecord(plan));
  }

  async create(actor: Actor, request: Request, body: unknown) {
    this.requireManagePermission(actor);
    const parsed = PlanManagementInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Plan configuration is invalid.');
    const session = await mongoose.startSession();
    let result: unknown;
    try {
      await session.withTransaction(async () => {
        const created = await this.plans.createPlan(actor, parsed.data, session);
        await this.audit.record(
          request,
          { action: 'plan.created', entity: 'plan', entityId: String(created._id), after: created },
          session,
        );
        result = toManagementRecord(created);
      });
      return result;
    } catch (error) {
      if (isDuplicateKey(error))
        throw new ConflictException('A plan with this key already exists.');
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async update(actor: Actor, request: Request, planId: string, body: unknown) {
    this.requireManagePermission(actor);
    if (!mongoose.Types.ObjectId.isValid(planId))
      throw new BadRequestException('Plan ID is invalid.');
    const parsed = PlanManagementPatchSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Plan update is invalid.');
    const session = await mongoose.startSession();
    let result: unknown;
    try {
      await session.withTransaction(async () => {
        const existing = await this.plans.findPlanForManagement(actor, planId, session);
        if (!existing) throw new NotFoundException('Plan not found.');
        const merged = PlanManagementInputSchema.safeParse({
          key: existing.key,
          name: existing.name,
          tier: existing.tier,
          priceMinPaise: existing.priceMinPaise,
          priceMaxPaise: existing.priceMaxPaise,
          idQuota: existing.idQuota,
          gstRateBp: existing.gstRateBp,
          features: existing.features,
          active: existing.active,
          ...parsed.data,
        });
        if (!merged.success) throw new BadRequestException('Plan configuration is invalid.');
        const updated = await this.plans.updatePlan(actor, planId, parsed.data, session);
        if (!updated) throw new NotFoundException('Plan not found.');
        await this.audit.record(
          request,
          {
            action: parsed.data.active === false ? 'plan.deactivated' : 'plan.updated',
            entity: 'plan',
            entityId: planId,
            before: existing,
            after: updated,
          },
          session,
        );
        result = toManagementRecord(updated);
      });
      return result;
    } catch (error) {
      if (isDuplicateKey(error))
        throw new ConflictException('A plan with this key already exists.');
      throw error;
    } finally {
      await session.endSession();
    }
  }

  private requireManagePermission(actor: Actor): void {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.plansManage))
      throw new ForbiddenException('Permission denied.');
  }
}

function isDuplicateKey(error: unknown): error is { code: number } {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 11000);
}

function toManagementRecord(plan: {
  _id: unknown;
  key: string;
  name: string;
  tier: 'master_distributor' | 'distributor' | 'retailer';
  priceMinPaise: number;
  priceMaxPaise: number;
  idQuota: number | null;
  gstRateBp: number;
  features: Record<string, unknown>;
  active: boolean;
}) {
  return PlanManagementRecordSchema.parse({
    _id: String(plan._id),
    key: plan.key,
    name: plan.name,
    tier: plan.tier,
    priceMinPaise: plan.priceMinPaise,
    priceMaxPaise: plan.priceMaxPaise,
    idQuota: plan.idQuota,
    gstRateBp: plan.gstRateBp,
    features: plan.features,
    active: plan.active,
  });
}
