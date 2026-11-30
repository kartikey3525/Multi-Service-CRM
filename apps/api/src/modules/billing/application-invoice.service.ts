import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Money, Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import type { Actor } from '../../common/actor';
import { financialYearFor } from './invoice-number.service';
import { InvoiceRepository } from './invoice.repository';
import { PlanRepository } from './plan.repository';
import { PlanIdAllocationRepository } from './plan-id-allocation.repository';
import { planIdEntitlementStatus } from './plan-id-allocation-policy';

@Injectable()
export class PlanApplicationInvoiceService {
  constructor(
    @Inject(PlanRepository) private readonly plans: PlanRepository,
    @Inject(InvoiceRepository) private readonly invoices: InvoiceRepository,
    @Inject(PlanIdAllocationRepository) private readonly planIds: PlanIdAllocationRepository,
  ) {}

  async createDraftForApproval(
    actor: Actor,
    partnerId: string,
    applicationId: string,
    planId: string,
    amountPaise: number,
    expectedTier: 'master_distributor' | 'distributor' | 'retailer',
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.applicationsReview))
      throw new ForbiddenException('Permission denied.');
    if (![partnerId, applicationId, planId].every(Types.ObjectId.isValid))
      throw new BadRequestException('Partner, application, and plan IDs must be valid.');
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 0)
      throw new BadRequestException('Plan amount must be a non-negative integer number of paise.');

    const plan = await this.plans.findActivePlanForApplication(actor, planId, session);
    if (!plan) throw new NotFoundException('Active plan not found.');
    if (plan.tier !== expectedTier)
      throw new BadRequestException('Selected plan tier does not match the application.');
    if (amountPaise < plan.priceMinPaise || amountPaise > plan.priceMaxPaise)
      throw new BadRequestException('Plan amount is outside the configured price band.');

    try {
      const subtotal = Money.fromPaise(amountPaise);
      const tax = subtotal.percent(plan.gstRateBp);
      const total = subtotal.add(tax);
      const now = new Date();
      const invoice = await this.invoices.createApplicationDraftInvoice(
        actor,
        {
          number: `DRAFT-${applicationId}`,
          financialYear: financialYearFor(now),
          kind: 'plan',
          partnerId: new Types.ObjectId(partnerId),
          planId: new Types.ObjectId(planId),
          applicationId: new Types.ObjectId(applicationId),
          lines: [
            {
              description: plan.name,
              quantity: 1,
              unitPaise: subtotal.paise,
              gstRateBp: plan.gstRateBp,
            },
          ],
          subtotalPaise: subtotal.paise,
          taxPaise: tax.paise,
          totalPaise: total.paise,
          status: 'draft',
          createdAt: now,
          updatedAt: now,
        },
        session,
      );
      await this.planIds.createForApplication(
        actor,
        {
          partnerId: new Types.ObjectId(partnerId),
          applicationId: new Types.ObjectId(applicationId),
          invoiceId: invoice._id,
          planId: new Types.ObjectId(planId),
          quotaSnapshot: plan.idQuota ?? null,
          status: planIdEntitlementStatus(plan.idQuota ?? null, false),
        },
        session,
      );
      return invoice;
    } catch (error) {
      if (error instanceof RangeError)
        throw new BadRequestException('Plan quote exceeds the safe integer-paise range.');
      throw error;
    }
  }
}
