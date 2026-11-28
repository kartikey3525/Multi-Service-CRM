import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { PlanQuoteService } from '../src/modules/billing/plan-quote.service';

const actor = {
  userId: 'partner-user',
  kind: 'partner' as const,
  roleKeys: ['retailer'],
  permissions: new Set<string>([Permission.plansRead]),
  partnerId: 'partner-a',
  partnerPath: ['partner-a'],
};

const configuredPlan = {
  _id: '507f1f77bcf86cd799439011',
  key: 'retailer-basic',
  name: 'Retailer Basic',
  tier: 'retailer' as const,
  priceMinPaise: 1,
  priceMaxPaise: 20_000,
  idQuota: 5,
  gstRateBp: 1_800,
};

test('plan quote uses the inclusive configured band and half-up GST in integer paise', async () => {
  const service = new PlanQuoteService({
    findActivePlan: async () => configuredPlan,
  } as never);

  assert.deepEqual(await service.quote(actor, configuredPlan._id, { amountPaise: 3 }), {
    planId: configuredPlan._id,
    planName: 'Retailer Basic',
    tier: 'retailer',
    amountPaise: 3,
    gstRateBp: 1_800,
    gstPaise: 1,
    totalPaise: 4,
    currency: 'INR',
  });
  await assert.doesNotReject(() => service.quote(actor, configuredPlan._id, { amountPaise: 1 }));
  await assert.doesNotReject(() =>
    service.quote(actor, configuredPlan._id, { amountPaise: 20_000 }),
  );
});

test('plan quote rejects out-of-band, negative, fractional and unsafe integer amounts', async () => {
  const service = new PlanQuoteService({
    findActivePlan: async () => configuredPlan,
  } as never);

  for (const amountPaise of [0, -1, 20_001, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      service.quote(actor, configuredPlan._id, { amountPaise }),
      BadRequestException,
    );
  }
});

test('plan quote does not quote a plan that is not active', async () => {
  const service = new PlanQuoteService({ findActivePlan: async () => null } as never);
  await assert.rejects(
    service.quote(actor, configuredPlan._id, { amountPaise: 1 }),
    NotFoundException,
  );
});

test('plan quote rejects calculated GST totals outside the safe paise range', async () => {
  const service = new PlanQuoteService({
    findActivePlan: async () => ({
      ...configuredPlan,
      priceMinPaise: Number.MAX_SAFE_INTEGER,
      priceMaxPaise: Number.MAX_SAFE_INTEGER,
      gstRateBp: 10_000,
    }),
  } as never);
  await assert.rejects(
    service.quote(actor, configuredPlan._id, { amountPaise: Number.MAX_SAFE_INTEGER }),
    BadRequestException,
  );
});

test('plan quote repository permission is required before a quote can be returned', async () => {
  const service = new PlanQuoteService({
    findActivePlan: async () => configuredPlan,
  } as never);
  const lowerRole = { ...actor, permissions: new Set<string>() };
  await assert.rejects(
    service.quote(lowerRole, configuredPlan._id, { amountPaise: 1 }),
    /Permission denied/,
  );
});
