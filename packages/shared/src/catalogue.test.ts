import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ServiceCategoryInputSchema,
  ServiceFormFieldSchema,
  ServiceManagementInputSchema,
  type ServiceFormField,
  validateServiceFormSubmission,
} from './domain';

test('catalogue category contracts normalize keys and reject malformed category values', () => {
  assert.equal(
    ServiceCategoryInputSchema.parse({ key: 'gst_registration', name: 'GST Registration' }).key,
    'gst_registration',
  );
  assert.equal(ServiceCategoryInputSchema.safeParse({ key: 'bad key', name: 'x' }).success, false);
  assert.equal(
    ServiceCategoryInputSchema.safeParse({ key: 'gst_registration', name: 'x'.repeat(121) })
      .success,
    false,
  );
});

test('service management accepts an unpriced draft but blocks invalid integer-paise values', () => {
  const service = ServiceManagementInputSchema.parse({
    key: 'gst_return',
    name: 'GST return filing',
    category: 'Tax and compliance',
    basePricePaise: null,
    costPaise: null,
    gstRateBps: 1800,
    requiredDocuments: ['PAN card'],
    turnaroundHours: 48,
    active: true,
  });
  assert.equal(service.basePricePaise, null);
  assert.equal(
    ServiceManagementInputSchema.safeParse({
      ...service,
      basePricePaise: 1.5,
    }).success,
    false,
  );
  assert.equal(
    ServiceManagementInputSchema.safeParse({
      ...service,
      costPaise: 500,
      basePricePaise: 400,
    }).success,
    false,
  );
});

test('service form fields allow supported types and require select options', () => {
  const field = {
    key: 'business_name',
    label: 'Business name',
    type: 'text',
    required: true,
  };
  assert.equal(ServiceFormFieldSchema.safeParse(field).success, true);
  assert.equal(ServiceFormFieldSchema.safeParse({ ...field, type: 'script' }).success, false);
  assert.equal(ServiceFormFieldSchema.safeParse({ ...field, type: 'select' }).success, false);
  assert.equal(
    ServiceFormFieldSchema.safeParse({ ...field, type: 'select', options: ['Pvt Ltd', 'LLP'] })
      .success,
    true,
  );
});

test('published form submissions enforce required, type, and select-option rules', () => {
  const fields: ServiceFormField[] = [
    { key: 'business_name', label: 'Business name', type: 'text', required: true },
    { key: 'entity_type', label: 'Entity type', type: 'select', required: true, options: ['LLP'] },
    { key: 'employee_count', label: 'Employees', type: 'number', required: false },
  ];
  assert.deepEqual(
    validateServiceFormSubmission(fields, {
      business_name: 'Northwind Services',
      entity_type: 'LLP',
      employee_count: 4,
    }),
    { success: true, errors: [] },
  );
  assert.equal(
    validateServiceFormSubmission(fields, { business_name: '', entity_type: 'Private Ltd' })
      .success,
    false,
  );
  assert.equal(
    validateServiceFormSubmission(fields, {
      business_name: 'Valid',
      entity_type: 'LLP',
      employee_count: 'NaN',
    }).success,
    false,
  );
});

test('published form validation rejects malformed phone and impossible calendar dates', () => {
  const fields: ServiceFormField[] = [
    { key: 'mobile', label: 'Mobile', type: 'phone', required: true },
    { key: 'date_of_birth', label: 'Date of birth', type: 'date', required: true },
  ];
  assert.equal(
    validateServiceFormSubmission(fields, { mobile: '9876543210', date_of_birth: '2026-12-01' })
      .success,
    true,
  );
  assert.equal(
    validateServiceFormSubmission(fields, { mobile: 'abc', date_of_birth: '2026-02-30' }).success,
    false,
  );
});
