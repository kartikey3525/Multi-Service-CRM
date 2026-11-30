import assert from 'node:assert/strict';
import test from 'node:test';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../src/common/actor';
import { PlanApplicationInvoiceService } from '../src/modules/billing/application-invoice.service';

const partnerId = '507f1f77bcf86cd799439011';
const planId = '507f1f77bcf86cd799439012';
const applicationId = '507f1f77bcf86cd799439013';
const session = {} as import('mongoose').ClientSession;

function actor(permissions = new Set<string>([Permission.applicationsReview])): Actor {
  return { userId: 'admin-user', kind: 'admin', roleKeys: ['kyc_reviewer'], permissions };
}

function repositories(overrides: { plan?: unknown; createError?: Error } = {}) {
  const calls: { planLookups: unknown[]; invoices: unknown[]; entitlements: unknown[] } = {
    planLookups: [],
    invoices: [],
    entitlements: [],
  };
  const plans = {
    findActivePlanForApplication: async (...args: unknown[]) => {
      calls.planLookups.push(args);
      return 'plan' in overrides
        ? overrides.plan
        : {
            _id: planId,
            name: 'Retailer Starter',
            tier: 'retailer',
            priceMinPaise: 10_000,
            priceMaxPaise: 100_000,
            gstRateBp: 1_800,
          };
    },
  };
  const invoices = {
    createApplicationDraftInvoice: async (...args: unknown[]) => {
      calls.invoices.push(args);
      if (overrides.createError) throw overrides.createError;
      return { ...(args[1] as object), _id: new (await import('mongoose')).Types.ObjectId() };
    },
  };
  const planIds = {
    createForApplication: async (...args: unknown[]) => {
      calls.entitlements.push(args);
    },
  };
  return { plans, invoices, planIds, calls };
}

test('approval invoice snapshots configured plan and paise totals into a draft', async () => {
  const repos = repositories();
  const service = new PlanApplicationInvoiceService(
    repos.plans as never,
    repos.invoices as never,
    repos.planIds as never,
  );

  const draft = await service.createDraftForApproval(
    actor(),
    partnerId,
    applicationId,
    planId,
    50_000,
    'retailer',
    session,
  );

  assert.equal(draft.kind, 'plan');
  assert.equal(draft.status, 'draft');
  assert.equal(String(draft.partnerId), partnerId);
  assert.equal(String(draft.applicationId), applicationId);
  assert.equal(String(draft.planId), planId);
  assert.equal(draft.subtotalPaise, 50_000);
  assert.equal(draft.taxPaise, 9_000);
  assert.equal(draft.totalPaise, 59_000);
  assert.deepEqual(draft.lines, [
    { description: 'Retailer Starter', quantity: 1, unitPaise: 50_000, gstRateBp: 1_800 },
  ]);
  assert.equal(repos.calls.planLookups.length, 1);
  assert.equal(repos.calls.invoices.length, 1);
  assert.equal(repos.calls.entitlements.length, 1);
  const entitlementInput = (repos.calls.entitlements[0] as unknown[])[1] as {
    partnerId: { toString(): string };
    applicationId: { toString(): string };
    invoiceId: { toString(): string };
    planId: { toString(): string };
    quotaSnapshot: number | null;
    status: string;
  };
  assert.equal(entitlementInput.partnerId.toString(), partnerId);
  assert.equal(entitlementInput.applicationId.toString(), applicationId);
  assert.equal(entitlementInput.planId.toString(), planId);
  assert.equal(entitlementInput.quotaSnapshot, null);
  assert.equal(entitlementInput.status, 'awaiting_payment');
  assert.equal((repos.calls.entitlements[0] as unknown[])[2], session);
  assert.equal((repos.calls.planLookups[0] as unknown[])[2], session);
  assert.equal((repos.calls.invoices[0] as unknown[])[2], session);
});

test('approval invoice rejects amounts outside the configured plan band without writing', async () => {
  const repos = repositories();
  const service = new PlanApplicationInvoiceService(
    repos.plans as never,
    repos.invoices as never,
    repos.planIds as never,
  );

  await assert.rejects(
    service.createDraftForApproval(
      actor(),
      partnerId,
      applicationId,
      planId,
      9_999,
      'retailer',
      session,
    ),
    /outside the configured price band/i,
  );
  assert.equal(repos.calls.invoices.length, 0);
});

test('approval invoice rejects unavailable plans without writing', async () => {
  const repos = repositories({ plan: null });
  const service = new PlanApplicationInvoiceService(
    repos.plans as never,
    repos.invoices as never,
    repos.planIds as never,
  );

  await assert.rejects(
    service.createDraftForApproval(
      actor(),
      partnerId,
      applicationId,
      planId,
      50_000,
      'retailer',
      session,
    ),
    /active plan not found/i,
  );
  assert.equal(repos.calls.invoices.length, 0);
});

test('approval invoice rejects a plan for a different requested partner tier', async () => {
  const repos = repositories();
  const service = new PlanApplicationInvoiceService(
    repos.plans as never,
    repos.invoices as never,
    repos.planIds as never,
  );

  await assert.rejects(
    service.createDraftForApproval(
      actor(),
      partnerId,
      applicationId,
      planId,
      50_000,
      'master_distributor',
      session,
    ),
    /tier does not match/i,
  );
  assert.equal(repos.calls.invoices.length, 0);
});

test('approval invoice requires review permission before repository access', async () => {
  const repos = repositories();
  const service = new PlanApplicationInvoiceService(
    repos.plans as never,
    repos.invoices as never,
    repos.planIds as never,
  );

  await assert.rejects(
    service.createDraftForApproval(
      actor(new Set()),
      partnerId,
      applicationId,
      planId,
      50_000,
      'retailer',
      session,
    ),
    /permission denied/i,
  );
  assert.equal(repos.calls.planLookups.length, 0);
  assert.equal(repos.calls.invoices.length, 0);
});
