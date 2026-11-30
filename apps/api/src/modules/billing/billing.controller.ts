import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Request } from 'express';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { RequirePermission } from '../identity/identity.decorator';
import { InvoiceRepository } from './invoice.repository';
import { PaymentService } from './payment.service';
import { InvoiceLifecycleService } from './invoice-lifecycle.service';
import { PlanQuoteService } from './plan-quote.service';
import { PlanManagementService } from './plan-management.service';
import { PaymentInstructionsService } from './payment-instructions.service';
import { PlanIdAllocationService } from './plan-id-allocation.service';

type BillingRequest = Request & { actor?: Actor };

@Controller('v1/billing')
export class BillingController {
  constructor(
    @Inject(InvoiceRepository) private readonly invoices: InvoiceRepository,
    @Inject(PlanQuoteService) private readonly plans: PlanQuoteService,
    @Inject(PlanIdAllocationService) private readonly planIds: PlanIdAllocationService,
  ) {}

  @Get('plan-id-entitlements')
  @RequirePermission(Permission.invoicesRead, 'partner')
  async listPlanIdEntitlements(@Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.planIds.listForPartner(request.actor);
  }

  @Get('plans')
  @RequirePermission(Permission.plansRead)
  async listPlans(@Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.plans.listActivePlans(request.actor);
  }

  @Post('plans/:planId/quote')
  @HttpCode(200)
  @RequirePermission(Permission.plansRead)
  async quotePlan(
    @Param('planId') planId: string,
    @Body() body: unknown,
    @Req() request: BillingRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.plans.quote(request.actor, planId, body);
  }

  @Get('invoices')
  @RequirePermission(Permission.invoicesRead)
  async listInvoices(@Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.invoices.listInvoices(request.actor).sort({ issuedAt: -1 }).limit(100).lean();
  }

  @Get('invoices/summary')
  @RequirePermission(Permission.invoicesRead)
  async invoiceSummary(@Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.invoices.summarizeInvoices(request.actor);
  }

  @Get('invoices/:invoiceId')
  @RequirePermission(Permission.invoicesRead)
  async getInvoice(@Param('invoiceId') invoiceId: string, @Req() request: BillingRequest) {
    if (!Types.ObjectId.isValid(invoiceId)) throw new BadRequestException('Invoice ID is invalid.');
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    const invoice = await this.invoices.findInvoice(request.actor, invoiceId);
    if (!invoice) throw new NotFoundException('Invoice not found.');
    return invoice;
  }

  @Get('payments')
  @RequirePermission(Permission.paymentsRead)
  async listPayments(
    @Query('invoiceId') invoiceId: string | undefined,
    @Req() request: BillingRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    if (invoiceId && !Types.ObjectId.isValid(invoiceId))
      throw new BadRequestException('Invoice ID is invalid.');
    const filter = invoiceId ? { invoiceId: new Types.ObjectId(invoiceId) } : {};
    return this.invoices.listPayments(request.actor, filter).sort({ paidAt: -1 }).limit(100).lean();
  }
}

@Controller('v1/admin/billing/invoices')
export class AdminBillingController {
  constructor(
    @Inject(PaymentService) private readonly payments: PaymentService,
    @Inject(InvoiceLifecycleService) private readonly lifecycle: InvoiceLifecycleService,
  ) {}

  @Post(':invoiceId/issue')
  @RequirePermission(Permission.invoicesIssue, 'admin')
  async issueInvoice(@Param('invoiceId') invoiceId: string, @Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.lifecycle.issueDraft(request.actor, request, invoiceId);
  }

  @Post(':invoiceId/void')
  @RequirePermission(Permission.invoicesIssue, 'admin')
  async voidInvoice(@Param('invoiceId') invoiceId: string, @Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.lifecycle.voidInvoice(request.actor, request, invoiceId);
  }

  @Post(':invoiceId/payments')
  @RequirePermission(Permission.paymentsRecord, 'admin')
  async recordPayment(
    @Param('invoiceId') invoiceId: string,
    @Body() body: unknown,
    @Req() request: BillingRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.payments.recordPlanInvoicePayment(request.actor, request, invoiceId, body);
  }
}

@Controller('v1/admin/billing/plans')
export class AdminPlanController {
  constructor(@Inject(PlanManagementService) private readonly plans: PlanManagementService) {}

  @Get()
  @RequirePermission(Permission.plansManage, 'admin')
  async listPlans(@Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.plans.list(request.actor);
  }

  @Post()
  @RequirePermission(Permission.plansManage, 'admin')
  async createPlan(@Body() body: unknown, @Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.plans.create(request.actor, request, body);
  }

  @Patch(':planId')
  @RequirePermission(Permission.plansManage, 'admin')
  async updatePlan(
    @Param('planId') planId: string,
    @Body() body: unknown,
    @Req() request: BillingRequest,
  ) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.plans.update(request.actor, request, planId, body);
  }
}

@Controller('v1/admin/billing/payment-instructions')
export class AdminBillingInstructionsController {
  constructor(
    @Inject(PaymentInstructionsService)
    private readonly paymentInstructions: PaymentInstructionsService,
  ) {}

  @Get()
  @RequirePermission(Permission.invoicesIssue, 'admin')
  async getInstructions(@Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.paymentInstructions.get(request.actor);
  }

  @Put()
  @RequirePermission(Permission.invoicesIssue, 'admin')
  async updateInstructions(@Body() body: unknown, @Req() request: BillingRequest) {
    if (!request.actor) throw new BadRequestException('Actor identity is missing.');
    return this.paymentInstructions.update(request.actor, request, body);
  }
}
