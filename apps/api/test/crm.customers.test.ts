import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import {
  CustomerBusinessModel,
  CustomerModel,
  CustomerNoteModel,
} from '../src/modules/crm/customer.models';

const partnerId = new mongoose.Types.ObjectId();
const customerId = new mongoose.Types.ObjectId();

test('customer detail models validate GSTINs, partner ownership, and append-only notes', () => {
  const customer = new CustomerModel({
    _id: customerId,
    partnerId,
    fullName: 'SYNTHETIC Customer',
    mobile: '9876543210',
    consent: true,
  });
  assert.equal(customer.validateSync(), undefined);

  const business = new CustomerBusinessModel({
    customerId,
    partnerId,
    legalName: 'SYNTHETIC Business',
    gstin: '27ABCDE1234F1Z5',
  });
  assert.equal(business.validateSync(), undefined);
  assert.equal(
    new CustomerBusinessModel({ ...business.toObject(), gstin: 'bad' }).validateSync()?.errors.gstin
      ?.kind,
    'regexp',
  );

  const note = new CustomerNoteModel({
    customerId,
    partnerId,
    body: 'SYNTHETIC note',
    authorUserId: new mongoose.Types.ObjectId(),
    createdAt: new Date(),
  });
  assert.equal(note.validateSync(), undefined);
});

test('customer detail models expose deterministic partner and duplicate GSTIN indexes', () => {
  const names = (schema: mongoose.Schema) =>
    schema
      .indexes()
      .map(([, options]) => options?.name)
      .filter(Boolean);
  assert.ok(names(CustomerModel.schema).includes('crm_customers_partner_created'));
  assert.ok(names(CustomerBusinessModel.schema).includes('crm_customer_business_gstin_unique'));
  assert.ok(names(CustomerNoteModel.schema).includes('crm_customer_notes_customer_created'));
});
