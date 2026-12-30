import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InvoiceSummarySchema, Money, Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { Types } from 'mongoose';
import {
  InvoiceModel,
  NumberSequenceModel,
  PaymentModel,
  type InvoiceRecord,
  type PaymentRecord,
  type InvoiceStatus,
} from './models';

type Filter = Record<string, unknown>;

@Injectable()
export class InvoiceRepository {
  async createOrderInvoice(
    actor: Actor,
    input: {
      orderId: Types.ObjectId;
      partnerId: Types.ObjectId;
      amountPaise: number;
      description: string;
      taxablePaise?: number;
      gstRateBp?: number;
      taxPaise?: number;
      cgstPaise?: number;
      sgstPaise?: number;
      igstPaise?: number;
      supplierStateCode?: string;
      recipientStateCode?: string;
      taxType?: 'intra_state' | 'inter_state';
    },
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.ordersProcess))
      throw new ForbiddenException('Order processing permission is required for invoice issuance.');
    const existing = await InvoiceModel.findOne(
      scopeToActor(
        actor,
        { orderId: input.orderId, partnerId: input.partnerId, kind: 'order' },
        'partnerId',
      ),
    )
      .session(session)
      .lean<InvoiceRecord>();
    if (existing) return existing;
    const now = new Date();
    const taxablePaise = input.taxablePaise ?? input.amountPaise;
    const taxPaise = input.taxPaise ?? input.amountPaise - taxablePaise;
    const invoice: InvoiceRecord = {
      number: `ORD-${input.orderId.toHexString()}`,
      financialYear: orderFinancialYearFor(now),
      kind: 'order',
      partnerId: input.partnerId,
      orderId: input.orderId,
      lines: [
        {
          description: input.description,
          quantity: 1,
          unitPaise: taxablePaise,
          gstRateBp: input.gstRateBp ?? 0,
        },
      ],
      subtotalPaise: taxablePaise,
      taxPaise,
      ...(input.cgstPaise === undefined ? {} : { cgstPaise: input.cgstPaise }),
      ...(input.sgstPaise === undefined ? {} : { sgstPaise: input.sgstPaise }),
      ...(input.igstPaise === undefined ? {} : { igstPaise: input.igstPaise }),
      ...(input.supplierStateCode ? { supplierStateCode: input.supplierStateCode } : {}),
      ...(input.recipientStateCode ? { recipientStateCode: input.recipientStateCode } : {}),
      ...(input.taxType ? { taxType: input.taxType } : {}),
      totalPaise: input.amountPaise,
      status: 'issued',
      issuedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const [created] = await InvoiceModel.create([invoice], { session });
    if (!created) throw new Error('Order invoice insert returned no document.');
    return created.toObject() as InvoiceRecord;
  }
  async ensureInvoiceSequence(financialYear: string): Promise<void> {
    try {
      await NumberSequenceModel.updateOne(
        { key: 'invoice', financialYear },
        { $setOnInsert: { key: 'invoice', financialYear, nextValue: 0 } },
        { upsert: true },
      );
    } catch (error) {
      // Parallel first-use upserts may race on the unique key; the winner's row is sufficient.
      if ((error as { code?: number }).code !== 11000) throw error;
      if (!(await NumberSequenceModel.exists({ key: 'invoice', financialYear }))) throw error;
    }
  }

  async incrementInvoiceSequence(financialYear: string, session: ClientSession): Promise<number> {
    const row = await NumberSequenceModel.findOneAndUpdate(
      { key: 'invoice', financialYear },
      { $inc: { nextValue: 1 } },
      { returnDocument: 'after', session },
    ).lean();
    if (!row) throw new Error(`Invoice sequence ${financialYear} was not initialized.`);
    return row.nextValue;
  }

  async createIssuedInvoice(actor: Actor, invoice: InvoiceRecord, session: ClientSession) {
    this.requirePermission(actor, Permission.invoicesIssue);
    if (actor.kind === 'partner' && !actor.partnerPath?.includes(String(invoice.partnerId)))
      throw new ForbiddenException('Invoice partner is outside the actor hierarchy.');
    const [created] = await InvoiceModel.create([invoice], { session });
    if (!created) throw new Error('Invoice insert returned no document.');
    return created;
  }

  async createApplicationDraftInvoice(
    actor: Actor,
    invoice: InvoiceRecord,
    session: ClientSession,
  ) {
    const scoped = SCOPE_BYPASS(actor, Permission.applicationsReview, {
      partnerId: invoice.partnerId,
      applicationId: invoice.applicationId,
    });
    if (invoice.kind !== 'plan' || invoice.status !== 'draft' || !invoice.applicationId)
      throw new ConflictException('Application draft invoices require a plan and application.');
    const [created] = await InvoiceModel.create(
      [
        {
          ...invoice,
          partnerId: scoped.partnerId as Types.ObjectId,
          applicationId: scoped.applicationId as Types.ObjectId,
        },
      ],
      { session },
    );
    if (!created) throw new Error('Application draft invoice insert returned no document.');
    return created.toObject();
  }

  listInvoices(actor: Actor, filter: Filter = {}) {
    this.requirePermission(actor, Permission.invoicesRead);
    return InvoiceModel.find(
      actor.kind === 'admin'
        ? SCOPE_BYPASS(actor, Permission.invoicesRead, filter)
        : scopeToActor(actor, filter, 'partnerId'),
    );
  }

  async summarizeInvoices(actor: Actor) {
    this.requirePermission(actor, Permission.invoicesRead);
    type InvoiceSummaryRow = { _id: string; count: number; totalPaise: number };
    const grouped = await InvoiceModel.aggregate<InvoiceSummaryRow>([
      {
        $match:
          actor.kind === 'admin'
            ? SCOPE_BYPASS(actor, Permission.invoicesRead, {})
            : aggregationScopeToActor(actor, {}),
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalPaise: { $sum: '$totalPaise' },
        },
      },
    ]);
    const statusKeys = ['draft', 'issued', 'paid', 'void'] as const;
    const byStatus: Record<(typeof statusKeys)[number], { count: number; totalPaise: number }> = {
      draft: { count: 0, totalPaise: 0 },
      issued: { count: 0, totalPaise: 0 },
      paid: { count: 0, totalPaise: 0 },
      void: { count: 0, totalPaise: 0 },
    };
    let invoiceCount = 0;
    let total = Money.zero();

    for (const row of grouped) {
      if (!(statusKeys as readonly string[]).includes(row._id))
        throw new Error(`Unsupported invoice status: ${row._id}`);
      if (!Number.isSafeInteger(row.count) || row.count < 0)
        throw new RangeError('Invoice summary count exceeds its safe integer range.');
      const amount = Money.fromPaise(Number(row.totalPaise));
      invoiceCount += row.count;
      if (!Number.isSafeInteger(invoiceCount))
        throw new RangeError('Invoice summary count exceeds its safe integer range.');
      total = total.add(amount);
      byStatus[row._id as InvoiceStatus] = { count: row.count, totalPaise: amount.paise };
    }

    return InvoiceSummarySchema.parse({
      currency: 'INR',
      invoiceCount,
      totalPaise: total.paise,
      byStatus,
    });
  }

  findInvoice(actor: Actor, invoiceId: string, session?: import('mongoose').ClientSession) {
    this.requirePermission(actor, Permission.invoicesRead);
    const filter = { _id: invoiceId };
    return InvoiceModel.findOne(
      actor.kind === 'admin'
        ? SCOPE_BYPASS(actor, Permission.invoicesRead, filter)
        : scopeToActor(actor, filter, 'partnerId'),
    )
      .session(session ?? null)
      .lean();
  }

  listPayments(actor: Actor, filter: Filter = {}) {
    this.requirePermission(actor, Permission.paymentsRead);
    return PaymentModel.find(
      actor.kind === 'admin'
        ? SCOPE_BYPASS(actor, Permission.paymentsRead, filter)
        : scopeToActor(actor, filter, 'partnerId'),
    ).select('-referenceKey');
  }

  async createPayment(
    actor: Actor,
    payment: PaymentRecord,
    session: import('mongoose').ClientSession,
  ) {
    this.requirePermission(actor, Permission.paymentsRecord);
    const partnerId = String(payment.partnerId);
    if (actor.kind === 'partner' && !actor.partnerPath?.includes(partnerId))
      throw new ForbiddenException('Payment partner is outside the actor hierarchy.');
    const [created] = await PaymentModel.create([payment], { session });
    if (!created) throw new Error('Payment insert returned no document.');
    return created;
  }

  async issueDraftInvoice(
    actor: Actor,
    invoiceId: string,
    number: string,
    financialYear: string,
    issuedAt: Date,
    session: ClientSession,
  ) {
    this.requirePermission(actor, Permission.invoicesIssue);
    const filter = { _id: invoiceId, status: 'draft' };
    return InvoiceModel.findOneAndUpdate(
      SCOPE_BYPASS(actor, Permission.invoicesIssue, filter),
      { $set: { number, financialYear, issuedAt, status: 'issued' } },
      { session, returnDocument: 'after', runValidators: true },
    ).lean();
  }

  async voidInvoice(actor: Actor, invoiceId: string, session: ClientSession) {
    this.requirePermission(actor, Permission.invoicesIssue);
    const filter = { _id: invoiceId, status: { $in: ['draft', 'issued'] } };
    return InvoiceModel.findOneAndUpdate(
      SCOPE_BYPASS(actor, Permission.invoicesIssue, filter),
      { $set: { status: 'void' } },
      { session, returnDocument: 'after', runValidators: true },
    ).lean();
  }

  async markPlanInvoicePaid(
    actor: Actor,
    invoiceId: string,
    session: import('mongoose').ClientSession,
  ) {
    this.requirePermission(actor, Permission.paymentsRecord);
    const filter = { _id: invoiceId, kind: 'plan', status: 'issued' };
    const invoice = await InvoiceModel.findOneAndUpdate(
      actor.kind === 'admin'
        ? SCOPE_BYPASS(actor, Permission.paymentsRecord, filter)
        : scopeToActor(actor, filter, 'partnerId'),
      { $set: { status: 'paid' } },
      { session, returnDocument: 'after' },
    ).lean();
    if (!invoice) throw new ConflictException('Invoice is no longer eligible for payment.');
    return invoice;
  }

  private requirePermission(actor: Actor, permission: string) {
    if (!actor.permissions.has(permission)) throw new ForbiddenException('Permission denied.');
  }
}

function orderFinancialYearFor(date: Date): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  return month >= 4
    ? `${year}-${String((year + 1) % 100).padStart(2, '0')}`
    : `${year - 1}-${String(year % 100).padStart(2, '0')}`;
}

/** Admin-wide reads are explicit and still require the route's declared permission. */
function SCOPE_BYPASS(actor: Actor, permission: string, filter: Filter): Filter {
  if (actor.kind !== 'admin' || !actor.permissions.has(permission))
    throw new ForbiddenException('The named administrator scope bypass is not authorized.');
  return scopeToActor(actor, filter);
}

/** Aggregation pipelines do not cast string IDs the way Mongoose queries do. */
function aggregationScopeToActor(actor: Actor, filter: Filter): Filter {
  const scope = scopeToActor(actor, filter, 'partnerId');
  if (actor.kind === 'admin' || !actor.partnerPath?.length) return scope;
  return {
    $and: [filter, { partnerId: { $in: actor.partnerPath.map((id) => new Types.ObjectId(id)) } }],
  };
}
