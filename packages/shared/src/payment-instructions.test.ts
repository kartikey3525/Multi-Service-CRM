import assert from 'node:assert/strict';
import test from 'node:test';
import { BillingPaymentInstructionsSchema } from './index.js';

test('billing payment instructions normalize configured bank and UPI details', () => {
  assert.deepEqual(
    BillingPaymentInstructionsSchema.parse({
      beneficiaryName: ' Service Network Pvt Ltd ',
      bankName: ' Example Bank ',
      accountNumber: '001234567890',
      ifscCode: ' abcd0123456 ',
      upiVpa: 'payments@example',
    }),
    {
      beneficiaryName: 'Service Network Pvt Ltd',
      bankName: 'Example Bank',
      accountNumber: '001234567890',
      ifscCode: 'ABCD0123456',
      upiVpa: 'payments@example',
    },
  );
});

test('billing payment instructions reject malformed or incomplete bank and UPI details', () => {
  const valid = {
    beneficiaryName: 'Service Network Pvt Ltd',
    bankName: 'Example Bank',
    accountNumber: '001234567890',
    ifscCode: 'ABCD0123456',
    upiVpa: 'payments@example',
  };
  for (const candidate of [
    { ...valid, accountNumber: '12345' },
    { ...valid, ifscCode: 'invalid value' },
    { ...valid, upiVpa: 'not-a-vpa' },
    { ...valid, extra: true },
    { ...valid, beneficiaryName: ' ' },
  ]) {
    assert.equal(BillingPaymentInstructionsSchema.safeParse(candidate).success, false);
  }
});
