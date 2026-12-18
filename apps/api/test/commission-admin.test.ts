import assert from 'node:assert/strict';
import test from 'node:test';
import { CommissionRuleModel } from '../src/modules/commissions/commission.models';
import {
  calculateCommissionPreview,
  parseCommissionRuleInput,
} from '../src/modules/commissions/commission-admin.rules';

test('commission admin input validates flat/percentage rules and date range', () => {
  const parsed = parseCommissionRuleInput({
    type: 'percentage',
    rateBps: 750,
    serviceId: '507f1f77bcf86cd799439011',
    priority: 10,
    effectiveFrom: '2026-01-01T00:00:00.000Z',
    effectiveTo: '2027-01-01T00:00:00.000Z',
  });
  assert.equal(parsed.type, 'percentage');
  assert.throws(() =>
    parseCommissionRuleInput({
      type: 'percentage',
      rateBps: 100001,
      priority: 0,
      effectiveFrom: '2026-01-01',
    }),
  );
  assert.throws(() =>
    parseCommissionRuleInput({
      type: 'flat',
      flatPaise: 10,
      priority: 0,
      effectiveFrom: '2027-01-01',
      effectiveTo: '2026-01-01',
    }),
  );
});

test('commission preview uses integer paise without writes', () => {
  assert.deepEqual(
    calculateCommissionPreview({ type: 'percentage', rateBps: 333, amountPaise: 10001 }),
    { amountPaise: 333, rateBps: 333 },
  );
  assert.deepEqual(
    calculateCommissionPreview({ type: 'flat', flatPaise: 2500, amountPaise: 10001 }),
    { amountPaise: 2500, flatPaise: 2500 },
  );
  assert.throws(() =>
    calculateCommissionPreview({ type: 'percentage', rateBps: 333, amountPaise: 1.5 }),
  );
});

test('commission rule model keeps priority and plan scope typed', () => {
  const model = new CommissionRuleModel({
    planId: '507f1f77bcf86cd799439012',
    priority: 2,
    rateBps: 500,
    effectiveFrom: new Date(),
    approvedAt: new Date(),
    version: 1,
  });
  assert.equal(model.validateSync(), undefined);
});
