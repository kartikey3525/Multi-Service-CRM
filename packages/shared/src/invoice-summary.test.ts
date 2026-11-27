import assert from 'node:assert/strict';
import test from 'node:test';
import { InvoiceSummarySchema } from './index.js';

test('invoice summary uses INR and safe integer-paise totals with every status bucket', () => {
  const zero = { count: 0, totalPaise: 0 };
  const summary = InvoiceSummarySchema.parse({
    currency: 'INR',
    invoiceCount: 1,
    totalPaise: 11_800,
    byStatus: {
      draft: zero,
      issued: zero,
      paid: { count: 1, totalPaise: 11_800 },
      void: zero,
    },
  });
  assert.equal(summary.currency, 'INR');
  assert.equal(summary.byStatus.draft.count, 0);
  assert.equal(summary.byStatus.paid.totalPaise, 11_800);
  assert.equal(
    InvoiceSummarySchema.safeParse({
      ...summary,
      byStatus: { ...summary.byStatus, paid: { count: 0, totalPaise: 0 } },
    }).success,
    false,
  );
  assert.equal(
    InvoiceSummarySchema.safeParse({
      currency: 'INR',
      invoiceCount: 1,
      totalPaise: 11_800.5,
      byStatus: { draft: zero, issued: zero, paid: zero, void: zero },
    }).success,
    false,
  );
  assert.equal(
    InvoiceSummarySchema.safeParse({
      currency: 'USD',
      invoiceCount: 0,
      totalPaise: 0,
      byStatus: { draft: zero, issued: zero, paid: zero, void: zero },
    }).success,
    false,
  );
});
