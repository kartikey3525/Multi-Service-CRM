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

test('partner welcome email provides the partner name and sign-in link without credentials', () => {
  const email = renderEmail('partner_welcome', {
    partnerName: 'Asha Services',
    loginUrl: 'https://crm.example.test/login',
  });
  assert.equal(email.subject, 'Your Service Network partner account is active');
  assert.match(email.text, /Asha Services/);
  assert.match(email.text, /https:\/\/crm\.example\.test\/login/);
  assert.match(email.text, /set your password|password reset/i);
  assert.doesNotMatch(email.text, /password:|temporary password|token=/i);
});

test('wallet top-up rejection email states the amount, reference, and finance reason as plain text', () => {
  const email = renderEmail('wallet_topup_rejected', {
    amountPaise: '123450',
    reason: 'The proof does not match the transfer reference.',
  });
  assert.equal(email.subject, 'Update about your wallet top-up request');
  assert.match(email.text, /₹1,234\.50/);
  assert.match(email.text, /The proof does not match the transfer reference\./);
  assert.doesNotMatch(email.text, /<html|undefined|token=/i);
});

test('wallet top-up rejection email rejects line breaks in user-controlled values', () => {
  assert.throws(() =>
    renderEmail('wallet_topup_rejected', {
      amountPaise: '123450',
      reason: 'Rejected\nOther header: forged',
    }),
  );
});
