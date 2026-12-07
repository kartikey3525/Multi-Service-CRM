import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseCommissionRule, calculateCommissionPaise } from './commission-engine';
import type { CommissionRuleCandidate } from './commission-engine';

test('commission precedence and effective-time matching', () => {
  const rules = [
    { id: 'global', effectiveFrom: new Date('2026-01-01'), version: 1, active: true, rateBps: 100 },
    {
      id: 'partner',
      partnerId: 'p1',
      effectiveFrom: new Date('2026-01-01'),
      version: 1,
      active: true,
      rateBps: 200,
    },
    {
      id: 'service',
      serviceId: 's1',
      effectiveFrom: new Date('2026-01-01'),
      version: 1,
      active: true,
      rateBps: 300,
    },
    {
      id: 'tier',
      serviceId: 's1',
      tier: 'retailer',
      effectiveFrom: new Date('2026-01-01'),
      version: 1,
      active: true,
      rateBps: 400,
    },
    {
      id: 'exact',
      serviceId: 's1',
      partnerId: 'p1',
      effectiveFrom: new Date('2026-01-01'),
      version: 1,
      active: true,
      rateBps: 500,
    },
  ] satisfies CommissionRuleCandidate[];
  assert.equal(
    chooseCommissionRule(rules, {
      serviceId: 's1',
      partnerId: 'p1',
      tier: 'retailer',
      at: new Date('2026-02-01'),
    })?.id,
    'exact',
  );
  assert.equal(
    chooseCommissionRule(rules.slice(0, 4), {
      serviceId: 's1',
      partnerId: 'p2',
      tier: 'retailer',
      at: new Date('2026-02-01'),
    })?.id,
    'tier',
  );
  assert.equal(
    chooseCommissionRule(rules, {
      serviceId: 's1',
      partnerId: 'p1',
      tier: 'retailer',
      at: new Date('2025-02-01'),
    }),
    undefined,
  );
});

test('commission calculation floors integer basis points and rejects unsafe overflow', () => {
  assert.equal(calculateCommissionPaise(10001, 333), 333);
  assert.equal(calculateCommissionPaise(10000, 0), 0);
  assert.throws(() => calculateCommissionPaise(Number.MAX_SAFE_INTEGER, 10001), /OVERFLOW/);
  assert.throws(() => calculateCommissionPaise(1.5, 100), /INVALID/);
});
