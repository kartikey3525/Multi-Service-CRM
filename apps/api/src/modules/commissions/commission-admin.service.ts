import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { Types } from 'mongoose';
import { AuditService } from '../identity/audit.service';
import { calculateCommissionPreview, parseCommissionRuleInput } from './commission-admin.rules';
import { CommissionAdminRepository } from './commission-admin.repository';

@Injectable()
export class CommissionAdminService {
  constructor(
    private readonly rules: CommissionAdminRepository,
    private readonly audit: AuditService,
  ) {}
  list(actor: Actor) {
    return this.rules.list(actor);
  }
  private toRecord(input: ReturnType<typeof parseCommissionRuleInput>) {
    const { serviceId, planId, partnerId, tier, effectiveTo, rateBps, flatPaise, ...rest } = input;
    delete (rest as { type?: unknown }).type;
    return {
      ...rest,
      ...(rateBps !== undefined ? { rateBps } : {}),
      ...(flatPaise !== undefined ? { flatPaise } : {}),
      ...(tier ? { tier } : {}),
      ...(effectiveTo
        ? { effectiveTo: effectiveTo instanceof Date ? effectiveTo : new Date(effectiveTo) }
        : {}),
      ...(serviceId ? { serviceId: new Types.ObjectId(serviceId) } : {}),
      ...(planId ? { planId: new Types.ObjectId(planId) } : {}),
      ...(partnerId ? { partnerId: new Types.ObjectId(partnerId) } : {}),
    };
  }
  async create(actor: Actor, request: Request, body: unknown) {
    let input;
    try {
      input = parseCommissionRuleInput(body);
    } catch {
      throw new BadRequestException('Commission rule is invalid.');
    }
    const created = await this.rules.create(actor, {
      ...this.toRecord(input),
      version: 1,
      approvedAt: new Date(),
      active: false,
    });
    await this.audit.record(request, {
      action: 'commission_rule_created',
      entity: 'commission_rule',
      ...(created?._id ? { entityId: created._id.toString() } : {}),
      after: created,
    });
    return created;
  }
  async update(actor: Actor, request: Request, id: string, body: unknown) {
    let input;
    try {
      input = parseCommissionRuleInput(body);
    } catch {
      throw new BadRequestException('Commission rule is invalid.');
    }
    const before = (await this.rules.list(actor)).find((rule) => rule._id.toString() === id);
    if (!before) throw new NotFoundException('Commission rule not found.');
    const updated = await this.rules.update(actor, id, this.toRecord(input));
    await this.audit.record(request, {
      action: 'commission_rule_updated',
      entity: 'commission_rule',
      entityId: id,
      before,
      after: updated,
    });
    return updated;
  }
  async toggle(actor: Actor, request: Request, id: string, active: boolean) {
    const before = (await this.rules.list(actor)).find((rule) => rule._id.toString() === id);
    if (!before) throw new NotFoundException('Commission rule not found.');
    const updated = await this.rules.update(actor, id, { active });
    await this.audit.record(request, {
      action: active ? 'commission_rule_activated' : 'commission_rule_deactivated',
      entity: 'commission_rule',
      entityId: id,
      before,
      after: updated,
    });
    return updated;
  }
  preview(body: unknown) {
    if (!body || typeof body !== 'object')
      throw new BadRequestException('Preview input is invalid.');
    try {
      return calculateCommissionPreview(body as never);
    } catch {
      throw new BadRequestException('Preview input is invalid.');
    }
  }
}
