import test from 'node:test';
import assert from 'node:assert/strict';
import { financialYearRange, summarizeAnnualCommission } from './annual-summary.rules';

test('financial years run from April through March', () => {
  const range = financialYearRange('2026');
  assert.equal(range.from.toISOString(), '2026-04-01T00:00:00.000Z');
  assert.equal(range.to.toISOString(), '2027-04-01T00:00:00.000Z');
});

test('annual summary totals integer-paise credits and reversals', () => {
  assert.deepEqual(
    summarizeAnnualCommission([
      { amountPaise: 10_001, direction: 'credit' },
      { amountPaise: 2_001, direction: 'debit' },
      { amountPaise: 999 },
    ]),
    { creditsPaise: 11_000, reversalsPaise: 2_001, netPaise: 8_999 },
  );
});

test('annual summary rejects unsafe or fractional paise and invalid years', () => {
  assert.throws(() => summarizeAnnualCommission([{ amountPaise: 1.5 }]));
  assert.throws(() =>
    summarizeAnnualCommission([{ amountPaise: Number.MAX_SAFE_INTEGER }, { amountPaise: 1 }]),
  );
  assert.throws(() => financialYearRange(1999));
});
