import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePayoutAmount, availableCommissionPaise } from './payout-rules';

test('payout amount requires safe integer, approved minimum and available balance', () => {
  assert.equal(validatePayoutAmount(5_000, 5_000, 5_500), undefined);
  assert.throws(() => validatePayoutAmount(4_999, 5_000, 5_500), /MINIMUM/);
  assert.throws(() => validatePayoutAmount(5_501, 5_000, 5_500), /BALANCE/);
  assert.throws(() => validatePayoutAmount(1.5, 1, 5_500), /INTEGER/);
});

test('available commission subtracts all non-cancelled payout requests', () => {
  assert.equal(availableCommissionPaise([1000, 500, 250], [200, 100]), 1_450);
  assert.equal(availableCommissionPaise([1000], [1000]), 0);
  assert.throws(() => availableCommissionPaise([Number.MAX_SAFE_INTEGER, 1], []), /INTEGER/);
  assert.throws(() => availableCommissionPaise([1000], [-1]), /INTEGER/);
});

test('payouts fail closed when settings are absent or amount is unsafe', () => {
  assert.throws(() => validatePayoutAmount(5_000, 0, 10_000), /NOT_ENABLED/);
  assert.throws(
    () => validatePayoutAmount(Number.MAX_SAFE_INTEGER + 1, 1, Number.MAX_SAFE_INTEGER),
    /INTEGER/,
  );
});
