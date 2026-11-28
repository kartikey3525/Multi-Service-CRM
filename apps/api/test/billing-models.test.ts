import assert from 'node:assert/strict';
import test from 'node:test';
import { InvoiceModel, PaymentModel, PlanModel } from '../src/modules/billing/models';

test('plans and invoices reject fractional paise and invalid invoice totals', async () => {
  const plan = new PlanModel({
    key: 'retailer',
    name: 'Retailer',
    tier: 'retailer',
    priceMinPaise: 10_000.5,
    priceMaxPaise: 20_000,
    gstRateBp: 1_800,
    features: {},
    active: true,
  });
  const planError = await plan.validate().then(
    () => null,
    (error: { errors: Record<string, unknown> }) => error,
  );
  assert.ok(planError?.errors.priceMinPaise);

  const invoice = new InvoiceModel({
    number: '2026-27/000001',
    financialYear: '2026-27',
    kind: 'plan',
    partnerId: '6a33b6b6b6b6b6b6b6b6b6b6',
    lines: [{ description: 'Retailer', quantity: 1, unitPaise: 1_000, gstRateBp: 1_800 }],
    subtotalPaise: 1_000,
    taxPaise: 180,
    totalPaise: 1_181,
    status: 'issued',
    issuedAt: new Date('2026-11-26T12:00:00.000Z'),
  });
  const invoiceError = await invoice.validate().then(
    () => null,
    (error: { errors: Record<string, { message: string }> }) => error,
  );
  assert.match(invoiceError?.errors.totalPaise?.message ?? '', /subtotal plus tax/);
});

test('plans permit an unset ID quota and reject fractional quotas', async () => {
  const plan = new PlanModel({
    key: 'no-quota',
    name: 'No quota',
    tier: 'retailer',
    priceMinPaise: 10_000,
    priceMaxPaise: 20_000,
    idQuota: null,
    gstRateBp: 1_800,
    features: {},
    active: true,
  });
  await assert.doesNotReject(plan.validate());

  plan.idQuota = 1.5;
  const error = await plan.validate().then(
    () => null,
    (validationError: { errors: Record<string, unknown> }) => validationError,
  );
  assert.ok(error?.errors.idQuota);
});

test('payments persist a globally unique normalized reference key', () => {
  const methodPath = PaymentModel.schema.path('method') as { enumValues?: string[] };
  assert.deepEqual(methodPath.enumValues, ['bank_transfer', 'upi', 'cheque']);
  assert.ok(PaymentModel.schema.path('referenceKey'));
  assert.ok(
    PaymentModel.schema
      .indexes()
      .some(
        ([keys, options]) =>
          JSON.stringify(keys) === JSON.stringify({ referenceKey: 1 }) && options.unique === true,
      ),
  );
});
