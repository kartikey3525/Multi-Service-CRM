import assert from 'node:assert/strict';
import test from 'node:test';
import { BillingPlanCatalogItemSchema, PlanQuoteInputSchema, PlanQuoteSchema } from './index.js';

const planId = '507f1f77bcf86cd799439011';

test('plan quote input accepts only non-negative safe integer paise', () => {
  assert.deepEqual(PlanQuoteInputSchema.parse({ amountPaise: 12_345 }), { amountPaise: 12_345 });
  for (const amountPaise of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(PlanQuoteInputSchema.safeParse({ amountPaise }).success, false);
  }
  assert.equal(PlanQuoteInputSchema.safeParse({ amountPaise: 1, ignored: true }).success, false);
});

test('plan quote response requires INR and reconciled integer-paise totals', () => {
  const quote = {
    planId,
    planName: 'Retailer Basic',
    tier: 'retailer',
    amountPaise: 3,
    gstRateBp: 1_800,
    gstPaise: 1,
    totalPaise: 4,
    currency: 'INR',
  };
  assert.deepEqual(PlanQuoteSchema.parse(quote), quote);
  assert.equal(PlanQuoteSchema.safeParse({ ...quote, totalPaise: 5 }).success, false);
  assert.equal(PlanQuoteSchema.safeParse({ ...quote, currency: 'USD' }).success, false);
});

test('plan catalogue item rejects an invalid configured price band', () => {
  const plan = {
    _id: planId,
    key: 'retailer-basic',
    name: 'Retailer Basic',
    tier: 'retailer',
    priceMinPaise: 100,
    priceMaxPaise: 1_000,
    idQuota: 5,
    gstRateBp: 1_800,
  };
  assert.equal(BillingPlanCatalogItemSchema.safeParse(plan).success, true);
  assert.equal(
    BillingPlanCatalogItemSchema.safeParse({ ...plan, priceMaxPaise: -1 }).success,
    false,
  );
});
