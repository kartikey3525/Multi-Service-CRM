import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BillingPlanCatalogItemSchema,
  Money,
  Permission,
  PlanQuoteInputSchema,
  PlanQuoteSchema,
} from '@franchise-crm/shared';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { PlanRepository } from './plan.repository';

@Injectable()
export class PlanQuoteService {
  constructor(@Inject(PlanRepository) private readonly plans: PlanRepository) {}

  async listActivePlans(actor: Actor) {
    return (await this.plans.listActivePlans(actor)).map((plan) =>
      BillingPlanCatalogItemSchema.parse({ ...plan, _id: String(plan._id) }),
    );
  }

  async quote(actor: Actor, planId: string, body: unknown) {
    if (!actor.permissions.has(Permission.plansRead))
      throw new ForbiddenException('Permission denied.');
    if (!Types.ObjectId.isValid(planId)) throw new BadRequestException('Plan ID is invalid.');

    const parsed = PlanQuoteInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Quote amount must be integer paise.');
    const plan = await this.plans.findActivePlan(actor, planId);
    if (!plan) throw new NotFoundException('Active plan not found.');

    const { amountPaise } = parsed.data;
    if (amountPaise < plan.priceMinPaise || amountPaise > plan.priceMaxPaise)
      throw new BadRequestException('Quote amount is outside the configured plan price band.');

    try {
      const amount = Money.fromPaise(amountPaise);
      const gst = amount.percent(plan.gstRateBp);
      const total = amount.add(gst);
      return PlanQuoteSchema.parse({
        planId: String(plan._id),
        planName: plan.name,
        tier: plan.tier,
        amountPaise: amount.paise,
        gstRateBp: plan.gstRateBp,
        gstPaise: gst.paise,
        totalPaise: total.paise,
        currency: 'INR',
      });
    } catch (error) {
      if (error instanceof RangeError)
        throw new BadRequestException('Calculated quote exceeds the safe integer-paise range.');
      throw error;
    }
  }
}
