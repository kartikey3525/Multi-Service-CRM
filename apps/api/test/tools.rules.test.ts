import test from 'node:test';
import assert from 'node:assert/strict';
import {
  financialYearFor,
  parseInvoiceClientInput,
  parsePartnerInvoiceInput,
} from '../src/modules/tools/tools.rules';

test('M10-02 parses a valid client and rejects malformed contact data', () => {
  assert.deepEqual(
    parseInvoiceClientInput({
      name: 'Asha Rao',
      businessName: 'Asha Services',
      mobile: '+919876543210',
      state: 'Maharashtra',
    }),
    {
      name: 'Asha Rao',
      businessName: 'Asha Services',
      email: null,
      mobile: '+919876543210',
      state: 'Maharashtra',
      gstin: null,
    },
  );
  assert.throws(() =>
    parseInvoiceClientInput({
      name: 'A',
      businessName: 'Asha Services',
      mobile: '123',
      state: 'MH',
    }),
  );
});

test('M10-02 validates integer-paise lines and reconciles intra-state GST', () => {
  const invoice = parsePartnerInvoiceInput(
    {
      issueDate: '2027-04-01',
      lines: [{ description: 'Filing', quantity: 2, unitAmountPaise: 10001, gstRateBps: 1800 }],
    },
    'Maharashtra',
    'Maharashtra',
  );
  assert.deepEqual(invoice, {
    issueDate: '2027-04-01',
    lines: [{ description: 'Filing', quantity: 2, unitAmountPaise: 10001, gstRateBps: 1800 }],
    subtotalPaise: 20002,
    cgstPaise: 1800,
    sgstPaise: 1800,
    igstPaise: 0,
    totalPaise: 23602,
  });
  assert.throws(() =>
    parsePartnerInvoiceInput(
      {
        issueDate: '2027-04-01',
        lines: [{ description: 'Bad', quantity: 1, unitAmountPaise: 1.5, gstRateBps: 1800 }],
      },
      'MH',
      'MH',
    ),
  );
});

test('M10-02 uses April-to-March financial years', () => {
  assert.equal(financialYearFor(new Date('2027-03-31T12:00:00Z')), '2026-27');
  assert.equal(financialYearFor(new Date('2027-04-01T12:00:00Z')), '2027-28');
});
