import assert from 'node:assert/strict';
import test from 'node:test';
import { PaymentMethodSchema, PaymentMethodValues } from './index.js';

test('manual invoice payment methods use the shared canonical allowlist', () => {
  assert.deepEqual(PaymentMethodValues, ['bank_transfer', 'upi', 'cheque']);
  for (const value of PaymentMethodValues)
    assert.equal(PaymentMethodSchema.safeParse(value).success, true);
  for (const value of ['bank transfer', 'UPI', 'cash', 'crypto']) {
    assert.equal(PaymentMethodSchema.safeParse(value).success, false);
  }
});
