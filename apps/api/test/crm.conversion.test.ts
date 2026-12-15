import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { CustomerModel } from '../src/modules/crm/customer.models';
import { canConvertLead, conversionInput } from '../src/modules/crm/lead.conversion';

test('conversion requires a scoped won lead and preserves synthetic contact fields', () => {
  assert.equal(canConvertLead('won'), true);
  assert.equal(canConvertLead('qualified'), false);
  const parsed = conversionInput.safeParse({ name: 'SYNTHETIC Customer', mobile: '9876543210' });
  assert.equal(parsed.success, true);
  const customer = new CustomerModel({
    partnerId: new mongoose.Types.ObjectId(),
    sourceLeadId: new mongoose.Types.ObjectId(),
    fullName: parsed.success ? parsed.data.name : '',
    mobile: parsed.success ? parsed.data.mobile : '',
    consent: true,
  });
  assert.equal(customer.validateSync(), undefined);
});

test('customer model exposes a unique source-lead link for idempotent conversion', () => {
  assert.ok(
    CustomerModel.schema
      .indexes()
      .some(([, options]) => options?.name === 'crm_customers_source_lead_unique'),
  );
});
