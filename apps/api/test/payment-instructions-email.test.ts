import assert from 'node:assert/strict';
import test from 'node:test';
import { renderEmail } from '../src/modules/notifications/email-templates';

test('plan invoice payment instruction email renders exact integer-paise INR and configured details as text', () => {
  const email = renderEmail('plan_invoice_payment_instructions', {
    applicantName: 'Asha',
    invoiceNumber: '2026-27/000001',
    amountPaise: '123450',
    beneficiaryName: 'Service Network Pvt Ltd',
    bankName: 'Example Bank',
    accountNumber: '001234567890',
    ifscCode: 'ABCD0123456',
    upiVpa: 'payments@example',
  });
  assert.equal(email.subject, 'Payment instructions for invoice 2026-27/000001');
  assert.match(email.text, /₹1,234\.50/);
  assert.match(email.text, /Account: 001234567890/);
  assert.match(email.text, /UPI: payments@example/);
  assert.doesNotMatch(email.text, /<html|NaN|undefined/);
});

test('plan invoice payment email rejects invalid paise rather than formatting a float', () => {
  assert.throws(() =>
    renderEmail('plan_invoice_payment_instructions', {
      applicantName: 'Asha',
      invoiceNumber: '2026-27/000001',
      amountPaise: '12.5',
      beneficiaryName: 'Service Network Pvt Ltd',
      bankName: 'Example Bank',
      accountNumber: '001234567890',
      ifscCode: 'ABCD0123456',
      upiVpa: 'payments@example',
    }),
  );
});
