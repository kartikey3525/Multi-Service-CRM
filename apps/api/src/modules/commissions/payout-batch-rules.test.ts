import assert from 'node:assert/strict';
import test from 'node:test';
import { computePayoutTax, payoutCsv, validateBankReference } from './payout-batch-rules';

test('TDS uses thresholded integer half-up basis-point math and reconciles gross', () => {
  assert.deepEqual(computePayoutTax(10_001, 500, 10_000), {
    grossPaise: 10_001,
    tdsPaise: 500,
    netPaise: 9_501,
  });
  assert.deepEqual(computePayoutTax(9_999, 500, 10_000), {
    grossPaise: 9_999,
    tdsPaise: 0,
    netPaise: 9_999,
  });
  assert.equal(computePayoutTax(3, 5_000, 0).tdsPaise, 2);
  assert.throws(() => computePayoutTax(Number.MAX_SAFE_INTEGER, 10_000, 0), /INTEGER/);
});

test('bank references are bounded and CSV contains only safe payout fields', () => {
  assert.equal(validateBankReference('  NEFT-2026/01  '), 'NEFT-2026/01');
  assert.throws(() => validateBankReference('   '), /REFERENCE/);
  const csv = payoutCsv([
    { reference: 'payout-123', amountPaise: 1001, tdsPaise: 50, netPaise: 951, status: 'paid' },
  ]);
  assert.match(csv, /reference,amountPaise,tdsPaise,netPaise,status/);
  assert.doesNotMatch(csv, /bank|PAN|account|secret/i);
});
