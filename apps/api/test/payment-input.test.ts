import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizePaymentReference,
  paymentRecordInputSchema,
} from '../src/modules/billing/payment.service';

test('payment references are trimmed and case-folded for global duplicate checks', () => {
  assert.equal(normalizePaymentReference('  UTR-AbC-123  '), 'UTR-ABC-123');
});

test('payment input accepts integer paise and a private proof key only', () => {
  const valid = paymentRecordInputSchema.safeParse({
    amountPaise: 125_000,
    method: 'bank_transfer',
    reference: 'UTR-ABC-123',
    paidAt: '2026-11-27T10:00:00.000Z',
    proofFileKey: 'private/billing-proof/receipt-123.pdf',
  });
  assert.equal(valid.success, true);

  for (const method of ['bank_transfer', 'upi', 'cheque']) {
    assert.equal(
      paymentRecordInputSchema.safeParse({
        amountPaise: 125_000,
        method,
        reference: 'UTR-ABC-123',
        paidAt: '2026-11-27T10:00:00.000Z',
      }).success,
      true,
    );
  }
  for (const method of ['crypto', 'bank transfer', 'UPI', 'cash']) {
    assert.equal(
      paymentRecordInputSchema.safeParse({
        amountPaise: 125_000,
        method,
        reference: 'UTR-ABC-123',
        paidAt: '2026-11-27T10:00:00.000Z',
      }).success,
      false,
    );
  }

  for (const invalid of [
    { amountPaise: 10.5, method: 'bank', reference: 'UTR-1', paidAt: '2026-11-27' },
    {
      amountPaise: Number.MAX_SAFE_INTEGER + 1,
      method: 'bank',
      reference: 'UTR-1',
      paidAt: '2026-11-27T10:00:00.000Z',
    },
    {
      amountPaise: 100,
      method: 'bank',
      reference: 'UTR-1',
      paidAt: '2026-11-27T10:00:00.000Z',
      proofFileKey: 'https://public.example.test/receipt.pdf',
    },
  ]) {
    assert.equal(paymentRecordInputSchema.safeParse(invalid).success, false);
  }
});
