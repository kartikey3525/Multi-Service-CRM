import assert from 'node:assert/strict';
import test from 'node:test';
import { PlanManagementInputSchema, PlanManagementPatchSchema } from './index.js';

const validPlan = {
  key: '  Retailer-Basic ',
  name: ' Retailer Basic ',
  tier: 'retailer',
  priceMinPaise: 10_000,
  priceMaxPaise: 20_000,
  idQuota: null,
  gstRateBp: 1_800,
  features: { support: true },
};

test('plan management normalizes keys and labels and accepts integer billing configuration', () => {
  assert.deepEqual(PlanManagementInputSchema.parse(validPlan), {
    ...validPlan,
    key: 'retailer-basic',
    name: 'Retailer Basic',
    active: true,
  });
});

test('plan management rejects invalid bands, fractions, unsafe values and malformed keys', () => {
  for (const candidate of [
    { ...validPlan, priceMinPaise: 20_001 },
    { ...validPlan, priceMaxPaise: 20_000.5 },
    { ...validPlan, idQuota: -1 },
    { ...validPlan, gstRateBp: Number.MAX_SAFE_INTEGER + 1 },
    { ...validPlan, key: 'contains spaces after normalization' },
    { ...validPlan, ignored: true },
  ]) {
    assert.equal(PlanManagementInputSchema.safeParse(candidate).success, false);
  }
});

test('plan management patch requires a non-empty subset and validates paired band changes', () => {
  assert.deepEqual(PlanManagementPatchSchema.parse({ active: false }), { active: false });
  assert.equal(PlanManagementPatchSchema.safeParse({}).success, false);
  assert.equal(PlanManagementPatchSchema.safeParse({ active: 'false' }).success, false);
  assert.equal(
    PlanManagementPatchSchema.safeParse({ priceMinPaise: 30_000, priceMaxPaise: 20_000 }).success,
    false,
  );
});
