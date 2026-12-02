import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AdminOrderQueueResponseSchema,
  ServiceCategoryInputSchema,
  ServiceFormFieldSchema,
  ServicePricingDraftSchema,
  OrderCancelInputSchema,
  OrderDraftInputSchema,
  PartnerOrderStatusLinkResponseSchema,
  PartnerOrderDetailResponseSchema,
  PublicOrderStatusResponseSchema,
  ServiceManagementInputSchema,
  type ServiceFormField,
  validateServiceFormSubmission,
} from './domain';

test('public order status contracts allow only redacted capability fields', () => {
  const timestamp = '2026-12-02T10:00:00.000Z';
  const status = {
    orderNumber: 'ABC12345',
    status: 'draft',
    serviceName: 'SYNTHETIC-Service',
    updatedAt: timestamp,
    events: [{ status: 'draft', date: timestamp, note: 'Draft created' }],
  };
  assert.deepEqual(PublicOrderStatusResponseSchema.parse(status), status);
  assert.equal(
    PublicOrderStatusResponseSchema.safeParse({ ...status, customerEmail: 'private@example.test' })
      .success,
    false,
  );
  assert.equal(
    PartnerOrderStatusLinkResponseSchema.safeParse({
      token: 'x'.repeat(43),
      expiresAt: timestamp,
      partnerId: 'internal',
    }).success,
    false,
  );
});

test('admin order queue response is bounded to safe draft summary fields', () => {
  const record = {
    _id: '64b400000000000000000001',
    orderNumber: '64b400000000000000000001',
    partnerId: '64b200000000000000000001',
    partner: { code: 'SYN-1001', businessName: 'SYNTHETIC-Partner' },
    customerName: 'SYNTHETIC-Customer',
    serviceId: '64b300000000000000000001',
    serviceName: 'SYNTHETIC-Service',
    status: 'draft',
    totalPaise: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
  assert.deepEqual(
    AdminOrderQueueResponseSchema.parse({ items: [record], total: 1, page: 1, pageSize: 25 }),
    { items: [record], total: 1, page: 1, pageSize: 25 },
  );
  assert.equal(
    AdminOrderQueueResponseSchema.safeParse({
      items: [{ ...record, requestHash: 'internal' }],
      total: 1,
      page: 1,
      pageSize: 25,
    }).success,
    false,
  );
  assert.equal(
    AdminOrderQueueResponseSchema.safeParse({ items: [record], total: 1, page: 1, pageSize: 101 })
      .success,
    false,
  );
  assert.equal(
    AdminOrderQueueResponseSchema.safeParse({
      items: [
        {
          ...record,
          partner: {
            code: 'SYN-1001',
            businessName: 'SYNTHETIC-Partner',
            email: 'private@example.test',
          },
        },
      ],
      total: 1,
      page: 1,
      pageSize: 25,
    }).success,
    false,
  );
});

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

test('pricing approvals and partner draft orders validate paise, opaque tax codes and idempotency keys', () => {
  const pricing = {
    pricePaise: 0,
    gstRateBps: 0,
    taxTreatmentCode: 'SYNTHETIC_UNSET',
    effectiveFrom: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(ServicePricingDraftSchema.safeParse(pricing).success, true);
  assert.equal(ServicePricingDraftSchema.safeParse({ ...pricing, pricePaise: 1.5 }).success, false);
  assert.equal(
    ServicePricingDraftSchema.safeParse({ ...pricing, gstRateBps: 10001 }).success,
    false,
  );
  assert.equal(
    ServicePricingDraftSchema.safeParse({ ...pricing, taxTreatmentCode: 'gst-law' }).success,
    false,
  );

  const draft = {
    idempotencyKey: 'SYNTHETIC-order-001',
    serviceId: '507f1f77bcf86cd799439012',
    formVersion: 1,
    customer: { name: 'SYNTHETIC-Customer', email: 'customer@example.test', mobile: '9876543212' },
    answers: { name: 'SYNTHETIC-Customer' },
  };
  assert.equal(OrderDraftInputSchema.safeParse(draft).success, true);
  assert.equal(
    OrderDraftInputSchema.safeParse({ ...draft, idempotencyKey: 'short' }).success,
    false,
  );
  assert.equal(
    OrderDraftInputSchema.safeParse({ ...draft, serviceId: 'not-an-id' }).success,
    false,
  );
  assert.equal(
    OrderDraftInputSchema.safeParse({ ...draft, answers: { 'bad key': 'value' } }).success,
    false,
  );
});

test('draft cancellation requires a bounded non-empty reason and rejects extra fields', () => {
  assert.equal(
    OrderCancelInputSchema.parse({ reason: '  Customer withdrew request  ' }).reason,
    'Customer withdrew request',
  );
  assert.equal(OrderCancelInputSchema.safeParse({ reason: '   ' }).success, false);
  assert.equal(OrderCancelInputSchema.safeParse({ reason: 'x'.repeat(301) }).success, false);
  assert.equal(
    OrderCancelInputSchema.safeParse({ reason: 'valid', partnerId: 'forged' }).success,
    false,
  );
});

test('partner order detail response is constrained to safe draft data and event fields', () => {
  const detail = {
    order: {
      id: '64b000000000000000000001',
      status: 'cancelled',
      serviceSnapshot: {
        key: 'synthetic_service',
        name: 'SYNTHETIC-Service',
        category: 'SYNTHETIC',
      },
      customer: { name: 'SYNTHETIC Customer' },
      formSnapshot: { version: 1, fields: [], answers: { customer_name: 'SYNTHETIC Customer' } },
      totalPaise: null,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    events: [
      { event: 'draft_created', createdAt: '2026-12-01T10:00:00.000Z' },
      {
        event: 'draft_cancelled',
        reason: 'SYNTHETIC-Reason',
        createdAt: '2026-12-01T10:05:00.000Z',
      },
    ],
  };
  assert.deepEqual(PartnerOrderDetailResponseSchema.parse(detail), detail);
  assert.equal(
    PartnerOrderDetailResponseSchema.safeParse({
      ...detail,
      order: { ...detail.order, requestHash: 'internal' },
    }).success,
    false,
  );
  assert.equal(
    PartnerOrderDetailResponseSchema.safeParse({
      ...detail,
      events: [{ ...detail.events[0], actorUserId: '64b000000000000000000002' }],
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
  assert.equal(
    validateServiceFormSubmission(fields, {
      business_name: 'Valid',
      entity_type: 'LLP',
      private_note: 'not in the approved form',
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
