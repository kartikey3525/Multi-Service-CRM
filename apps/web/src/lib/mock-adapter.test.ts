import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import {
  AuditRecordSchema,
  CustomerSchema,
  KycDocumentSchema,
  LedgerEntrySchema,
  LearningProgressSchema,
  InvoiceClientSchema,
  PartnerToolInvoiceSchema,
  NotificationSchema,
  OrderEventSchema,
  OrderSchema,
  PartnerLeadPageSchema,
  PartnerLeadSchema,
  PartnerSchema,
  PayoutSchema,
  ServiceSchema,
  TicketSchema,
  WalletSchema,
} from '@franchise-crm/shared';
import { mockApiFetch } from './mock-adapter';
import { demoApplications, demoDocuments, demoLoginUsers, demoPartners } from './demo-fixtures';
import {
  demoAudit,
  demoCustomers,
  demoLedger,
  demoNotifications,
  demoOrderEvents,
  demoOrders,
  demoPayouts,
  demoServices,
  demoTickets,
  demoWallets,
} from './demo-business-fixtures';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  clear() {
    this.values.clear();
  }
}

const localStorage = new MemoryStorage();
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { localStorage, location: { reload() {} } },
});

async function call(
  path: string,
  method = 'GET',
  body?: unknown,
  headers?: Record<string, string>,
) {
  const response = await mockApiFetch(`http://demo.local/api/v1${path}`, {
    method,
    ...(headers ? { headers } : {}),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('franchise-crm-mock-error-rate', '0');
});

test('mock seed contains 150 orders and rejects unauthenticated admin and partner access', async () => {
  assert.equal((await call('/orders')).status, 401);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const orders = await call('/orders?pageSize=200');
  assert.equal(orders.status, 200);
  assert.equal((orders.body as { total: number }).total, 150);
  assert.equal((await call('/admin/audit')).status, 403);
});

test('dashboard data endpoints return seeded summaries and role-scoped partner records', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const [partnerOrders, wallet, partnerTickets] = await Promise.all([
    call('/orders?pageSize=100'),
    call('/partner/wallet'),
    call('/partner/tickets'),
  ]);
  assert.equal(partnerOrders.status, 200);
  assert.ok((partnerOrders.body as { items: unknown[] }).items.length > 0);
  assert.equal(wallet.status, 200);
  assert.ok((wallet.body as { wallet: { balancePaise: number } }).wallet.balancePaise >= 0);
  assert.equal(partnerTickets.status, 200);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const [partners, applications, orders, topups, tickets] = await Promise.all([
    call('/admin/partners'),
    call('/admin/applications'),
    call('/admin/orders'),
    call('/admin/wallet/topups'),
    call('/admin/tickets'),
  ]);
  for (const response of [partners, applications, orders, topups, tickets])
    assert.equal(response.status, 200);
  assert.ok((orders.body as { items: unknown[] }).items.length > 0);
});

test('partner demo exposes a default-closed plan ID status after purchase without issuing IDs', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const result = await call('/billing/plan-id-entitlements');
  assert.equal(result.status, 200);
  const items = (result.body as { items: Array<{ quotaSnapshot: number | null; status: string }> })
    .items;
  assert.equal(items.length, 1);
  assert.equal(items[0]?.status, 'policy_required');
  assert.equal(items[0]?.quotaSnapshot, null);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  assert.equal((await call('/billing/plan-id-entitlements')).status, 403);
});

test('reports require reports permission and aggregate every seeded order and partner', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const response = await call('/admin/reports');
  assert.equal(response.status, 200);
  const report = response.body as {
    summary: {
      orderCount: number;
      grossOrderValuePaise: number;
      completedOrderCount: number;
      partnerCount: number;
      activePartnerCount: number;
    };
    ordersByStatus: Array<{ status: string; count: number; grossValuePaise: number }>;
    partnerActivity: Array<{
      partnerId: string;
      businessName: string;
      orderCount: number;
      completedOrderCount: number;
      grossValuePaise: number;
    }>;
  };
  assert.equal(report.summary.orderCount, 150);
  assert.equal(report.summary.partnerCount, 33);
  assert.ok(report.summary.activePartnerCount > 0);
  assert.equal(
    report.ordersByStatus.reduce((sum, row) => sum + row.count, 0),
    150,
  );
  assert.equal(
    report.ordersByStatus.reduce((sum, row) => sum + row.grossValuePaise, 0),
    report.summary.grossOrderValuePaise,
  );
  assert.equal(
    report.partnerActivity.reduce((sum, row) => sum + row.orderCount, 0),
    150,
  );
  assert.ok(report.partnerActivity.every((row) => row.businessName));
  assert.equal(
    report.partnerActivity.reduce((sum, row) => sum + row.completedOrderCount, 0),
    report.summary.completedOrderCount,
  );

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/admin/reports')).status, 403);
  localStorage.removeItem('franchise-crm-demo-user');
  assert.equal((await call('/admin/reports')).status, 401);
});

test('A11 settings include email, invoice, and SLA defaults and validate audited updates', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const initial = (await call('/admin/settings')).body as {
    settings: {
      gstRateBps: number;
      invoicePrefix: string;
      invoiceNumberFormat: string;
      emailTemplates: Record<string, string>;
      slaDefaults: { firstResponseHours: number; resolutionHours: number };
      calculatorDisclaimer: string;
      legalPages: { terms: string; privacy: string; refunds: string };
    };
  };
  assert.equal(initial.settings.invoicePrefix, 'SN');
  assert.ok(initial.settings.emailTemplates.applicationReceived);
  assert.equal(initial.settings.slaDefaults.firstResponseHours, 24);
  assert.equal(initial.settings.slaDefaults.resolutionHours, 72);

  const updated = await call('/admin/settings', 'PUT', {
    gstin: '27AABCS1234F1Z5',
    gstRateBps: 1200,
    intraState: false,
    invoicePrefix: 'CRM',
    invoiceNumberFormat: '{PREFIX}/{FY}/{SEQ}',
    calculatorDisclaimer: 'Configured income disclaimer for this test.',
    legalPages: {
      terms: 'Configured terms for this test.',
      privacy: 'Configured privacy for this test.',
      refunds: 'Configured refunds for this test.',
    },
    emailTemplates: {
      applicationReceived: 'Received: {{businessName}}',
      applicationApproved: 'Approved: {{businessName}}',
      orderStatusUpdate: 'Order {{orderNumber}}: {{status}}',
    },
    slaDefaults: { firstResponseHours: 12, resolutionHours: 48 },
  });
  assert.equal(updated.status, 200);
  const saved = (await call('/admin/settings')).body as { settings: typeof initial.settings };
  assert.equal(saved.settings.gstRateBps, 1200);
  assert.equal(saved.settings.invoiceNumberFormat, '{PREFIX}/{FY}/{SEQ}');
  assert.equal(saved.settings.emailTemplates.applicationReceived, 'Received: {{businessName}}');
  assert.deepEqual(saved.settings.slaDefaults, { firstResponseHours: 12, resolutionHours: 48 });
  assert.equal(saved.settings.calculatorDisclaimer, 'Configured income disclaimer for this test.');
  assert.deepEqual(saved.settings.legalPages, {
    terms: 'Configured terms for this test.',
    privacy: 'Configured privacy for this test.',
    refunds: 'Configured refunds for this test.',
  });
  assert.deepEqual((await call('/public/site')).body, {
    legalPages: saved.settings.legalPages,
  });
  assert.equal(
    ((await call('/public/income-calculator')).body as { disclaimer: string }).disclaimer,
    'Configured income disclaimer for this test.',
  );

  assert.equal(
    (
      await call('/admin/settings', 'PUT', {
        gstin: '27AABCS1234F1Z5',
        gstRateBps: 1800,
        invoicePrefix: 'SN',
        slaDefaults: { firstResponseHours: 72, resolutionHours: 24 },
      })
    ).status,
    400,
  );
  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  assert.ok(audit.items.some((item) => item.action === 'settings.updated'));
});

test('A11 audit filters by actor, record, and date while keeping access permissioned', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const matching = await call(
    '/admin/audit?actorUserId=64a100000000000000000001&record=application&from=2026-09-12&to=2026-09-12&q=application.reviewed',
  );
  assert.equal(matching.status, 200);
  assert.equal((matching.body as { total: number }).total, 1);
  const row = (matching.body as { items: Array<{ action: string; entity: string }> }).items[0]!;
  assert.equal(row.action, 'application.reviewed');
  assert.equal(row.entity, 'application');

  const noMatches = await call('/admin/audit?actorUserId=missing-user');
  assert.equal((noMatches.body as { total: number }).total, 0);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/admin/audit')).status, 403);
  localStorage.removeItem('franchise-crm-demo-user');
  assert.equal((await call('/admin/audit')).status, 401);
});

test('A11 user creation, role assignment, and status changes require admin user permissions and audit changes', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const created = await call('/admin/users', 'POST', {
    email: 'a11.ops@example.demo',
    name: 'A11 Operations Reviewer',
    password: 'TemporaryPass2026!',
    kind: 'admin',
    roleIds: ['64a500000000000000000004'],
  });
  assert.equal(created.status, 201);
  const userId = (created.body as { user: { _id: string; roleIds: string[] } }).user._id;
  assert.deepEqual((created.body as { user: { roleIds: string[] } }).user.roleIds, [
    '64a500000000000000000004',
  ]);
  assert.equal((created.body as { user: Record<string, unknown> }).user.password, undefined);
  assert.equal(
    (
      await call('/admin/users/64a100000000000000000001/roles', 'PUT', {
        roleIds: ['64a500000000000000000004'],
      })
    ).status,
    400,
  );

  const reassigned = await call(`/admin/users/${userId}/roles`, 'PUT', {
    roleIds: ['64a500000000000000000005'],
  });
  assert.equal(reassigned.status, 200);
  const disabled = await call(`/admin/users/${userId}`, 'PATCH', { status: 'disabled' });
  assert.equal(disabled.status, 200);
  const lookup = await call('/admin/users?q=a11.ops@example.demo');
  const listed = (lookup.body as { items: Array<{ status: string; roleIds: string[] }> }).items[0]!;
  assert.equal(listed.status, 'disabled');
  assert.deepEqual(listed.roleIds, ['64a500000000000000000005']);

  assert.equal(
    (
      await call('/admin/users', 'POST', {
        email: 'invalid-role@example.demo',
        name: 'Invalid Role',
        password: 'TemporaryPass2026!',
        kind: 'partner',
        roleIds: ['64a500000000000000000004'],
      })
    ).status,
    400,
  );
  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  const actions = audit.items.map((item) => item.action);
  assert.ok(actions.includes('admin_user.created'));
  assert.ok(actions.includes('admin_user.roles_assigned'));
  assert.ok(actions.includes('admin_user.status_changed'));

  localStorage.setItem('franchise-crm-demo-user', '64a700000000000000000004');
  assert.equal((await call('/admin/users')).status, 403);
  assert.equal((await call(`/admin/users/${userId}/roles`, 'PUT', { roleIds: [] })).status, 403);
});

test('application intake waits for email verification and retains applicant and KYC detail for review', async () => {
  const submission = await call('/public/applications', 'POST', {
    applicantName: 'Aditi Kulkarni',
    email: 'aditi.a4@example.demo',
    mobile: '+919876543211',
    businessName: 'Aditi Local Services',
    legalType: 'Private limited company',
    city: 'Pune',
    state: 'Maharashtra',
    pin: '411001',
    requestedTier: 'retailer',
  });
  assert.equal(submission.status, 201);
  const submitted = submission.body as {
    applicationId: string;
    verificationToken: string;
    uploadToken: string;
  };
  assert.ok(submitted.verificationToken);
  const beforeVerification = await call(
    `/public/applications/status?token=${submitted.applicationId}`,
  );
  assert.equal(
    (beforeVerification.body as { status: string }).status,
    'pending_email_verification',
  );

  const upload = new FormData();
  upload.set('uploadToken', submitted.uploadToken);
  upload.set('docType', 'identity_proof');
  upload.set(
    'file',
    new File(['demo applicant proof'], 'aditi-proof.pdf', { type: 'application/pdf' }),
  );
  const uploaded = await mockApiFetch(
    `http://demo.local/api/v1/files/kyc/applications/${submitted.applicationId}`,
    { method: 'POST', body: upload },
  );
  assert.equal(uploaded.status, 201);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const waiting = await call('/admin/applications?status=submitted');
  assert.ok(
    !(waiting.body as { items: Array<{ _id: string }> }).items.some(
      (item) => item._id === submitted.applicationId,
    ),
  );

  const verified = await call(
    `/public/applications/verify-email?token=${submitted.verificationToken}`,
  );
  assert.equal(verified.status, 200);
  const invalidVerification = await call('/public/applications/verify-email?token=not-a-token');
  assert.equal(invalidVerification.status, 400);
  const queue = await call('/admin/applications?status=submitted');
  const item = (queue.body as { items: Array<{ _id: string; applicantName: string }> }).items.find(
    (candidate) => candidate._id === submitted.applicationId,
  );
  assert.equal(item?.applicantName, 'Aditi Kulkarni');
  const detail = await call(`/admin/applications/${submitted.applicationId}`);
  const applicationDetail = detail.body as {
    application: { email: string; mobile: string; legalType: string; pin: string };
    documents: Array<{ docType: string; objectKey: string; visibility?: string }>;
  };
  assert.equal(applicationDetail.application.email, 'aditi.a4@example.demo');
  assert.equal(applicationDetail.application.mobile, '+919876543211');
  assert.equal(applicationDetail.application.legalType, 'Private limited company');
  assert.equal(applicationDetail.application.pin, '411001');
  assert.equal(applicationDetail.documents[0]?.docType, 'identity_proof');
  assert.ok(applicationDetail.documents[0]?.objectKey.startsWith('private/demo/applications/'));
  assert.equal('url' in (applicationDetail.documents[0] ?? {}), false);
});

test('application review requires valid action data and approval provisions one pending-payment partner', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const applicationId = '64a200000000000000000001';
  assert.equal((await call(`/admin/applications/${applicationId}/reject`, 'POST')).status, 400);
  const eligible = await call('/admin/applications/eligible-parents?tier=distributor');
  const parentOptions = eligible.body as unknown as Array<{ id: string; tier?: string }>;
  assert.ok(parentOptions.length > 0);
  assert.ok(parentOptions.every((parent) => !parent.tier || parent.tier === 'master_distributor'));
  const retailerParents = await call('/admin/applications/eligible-parents?tier=retailer');
  const retailerOptions = retailerParents.body as unknown as Array<{ id: string; tier?: string }>;
  assert.ok(retailerOptions.some((parent) => parent.id === '64a100000000000000000004'));
  assert.ok(retailerOptions.every((parent) => !parent.tier || parent.tier === 'distributor'));

  const approved = await call(`/admin/applications/${applicationId}/approve`, 'POST', {
    parentId: '64a100000000000000000004',
  });
  assert.equal(approved.status, 201);
  assert.equal((approved.body as { status: string }).status, 'pending_payment');
  assert.equal(
    (
      await call(`/admin/applications/${applicationId}/approve`, 'POST', {
        parentId: '64a100000000000000000004',
      })
    ).status,
    409,
  );
  const partners = (await call('/admin/partners')).body as unknown as Array<{
    businessName: string;
    parentId: string;
    status: string;
    path: string[];
  }>;
  const createdPartner = partners.find((partner) => partner.businessName === 'Desai Tax & Digital');
  assert.equal(createdPartner?.parentId, '64a100000000000000000004');
  assert.equal(createdPartner?.status, 'pending_payment');
  assert.ok(createdPartner?.path.includes('64a100000000000000000004'));
  const audit = (await call('/admin/audit')).body as {
    items: Array<{ action: string; entityId: string }>;
  };
  assert.ok(
    audit.items.some(
      (event) => event.action === 'application.approve' && event.entityId === applicationId,
    ),
    `approval audit event should exist; first events: ${JSON.stringify(audit.items.slice(0, 5))}`,
  );
});

test('partner search, details, KYC updates, and suspend/reactivate actions use current seeded data', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/admin/partners')).status, 403);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const id = '64a100000000000000000004';
  const detail = await call(`/admin/partners/${id}`);
  const partnerDetail = detail.body as {
    partner: { _id: string; parentId: string; status: string; path: string[] };
    downlineCount: number;
  };
  assert.equal(partnerDetail.partner._id, id);
  assert.equal(partnerDetail.partner.parentId, '64a100000000000000000003');
  assert.ok(partnerDetail.partner.path.includes('64a100000000000000000003'));
  assert.equal(
    (await call(`/admin/partners/${id}/status`, 'PUT', { status: 'suspended' })).status,
    200,
  );
  const suspended = await call(`/admin/partners/${id}`);
  assert.equal((suspended.body as { partner: { status: string } }).partner.status, 'suspended');
  const saved = await call(`/admin/partners/${id}/kyc-fields`, 'PATCH', { pan: 'ABCDE1234F' });
  assert.equal(saved.status, 200);
  assert.equal((await call(`/admin/partners/${id}/2fa-reset`, 'POST', {})).status, 201);
  assert.equal(
    (await call(`/admin/partners/${id}/status`, 'PUT', { status: 'active' })).status,
    200,
  );
  const rootId = '64a100000000000000000003';
  assert.equal(
    (await call(`/admin/partners/${rootId}/status`, 'PUT', { status: 'suspended' })).status,
    200,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/partner/wallet')).status, 403);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  assert.equal(
    (await call(`/admin/partners/${rootId}/status`, 'PUT', { status: 'active' })).status,
    200,
  );
  const audit = (await call('/admin/audit')).body as {
    items: Array<{ action: string; entityId: string }>;
  };
  assert.ok(
    audit.items.some(
      (event) => event.action === 'partner.kyc_fields_updated' && event.entityId === id,
    ),
  );
  assert.ok(
    audit.items.some(
      (event) => event.action === 'partner.2fa_reset_requested' && event.entityId === id,
    ),
  );
});

test('public plan catalogue and admin plan creation, editing, validation, and visibility are permissioned', async () => {
  const publicPlans = await call('/plans');
  assert.equal(publicPlans.status, 200);
  const publicItems = (publicPlans.body as { items: Array<{ tier: string; active: boolean }> })
    .items;
  assert.deepEqual(publicItems.map((plan) => plan.tier).sort(), [
    'distributor',
    'master_distributor',
    'retailer',
  ]);
  assert.ok(publicItems.every((plan) => plan.active));

  assert.equal((await call('/admin/plans')).status, 401);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/admin/plans')).status, 403);
  localStorage.setItem('franchise-crm-demo-user', '64a700000000000000000001');
  assert.equal((await call('/admin/plans')).status, 403);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const seeded = await call('/admin/plans');
  assert.equal(seeded.status, 200);
  const planRows = (seeded.body as { items: Array<{ id: string; name: string }> }).items;
  assert.ok(planRows.some((plan) => plan.name === 'Retail Partner Starter'));

  const invalid = await call('/admin/plans', 'POST', {
    name: 'Bad price',
    tier: 'retailer',
    minPricePaise: 500,
    maxPricePaise: 100,
    idQuota: 2,
  });
  assert.equal(invalid.status, 400);
  const invalidActive = await call('/admin/plans', 'POST', {
    name: 'Bad active flag',
    tier: 'retailer',
    minPricePaise: 0,
    maxPricePaise: 500,
    idQuota: 2,
    active: 'false',
  });
  assert.equal(invalidActive.status, 400);

  const created = await call('/admin/plans', 'POST', {
    name: 'Demo Growth Plan',
    description: 'A seeded-browser plan for review.',
    tier: 'distributor',
    minPricePaise: 1_000_000,
    maxPricePaise: 2_000_000,
    idQuota: 12,
    active: true,
  });
  assert.equal(created.status, 201);
  const createdPlan = (created.body as { plan: { id: string } }).plan;
  const edited = await call(`/admin/plans/${createdPlan.id}`, 'PATCH', {
    name: 'Demo Growth Plan Revised',
    minPricePaise: 1_500_000,
    maxPricePaise: 2_500_000,
    idQuota: 15,
    active: false,
  });
  assert.equal(edited.status, 200);

  const afterEdit = await call('/admin/plans');
  const revised = (afterEdit.body as { items: Array<Record<string, unknown>> }).items.find(
    (plan) => plan.id === createdPlan.id,
  );
  assert.equal(revised?.name, 'Demo Growth Plan Revised');
  assert.equal(revised?.idQuota, 15);
  assert.equal(revised?.active, false);
  const audit = await call('/admin/audit');
  const planAudits = (audit.body as { items: Array<{ action: string; entityId: string }> }).items;
  assert.ok(
    planAudits.some(
      (event) => event.action === 'plan.created' && event.entityId === createdPlan.id,
    ),
  );
  assert.ok(
    planAudits.some(
      (event) => event.action === 'plan.updated' && event.entityId === createdPlan.id,
    ),
  );
  const publicAfterEdit = await call('/plans');
  assert.ok(
    !(publicAfterEdit.body as { items: Array<{ id: string }> }).items.some(
      (plan) => plan.id === createdPlan.id,
    ),
  );
});

test('service catalogue, admin configuration, categories, and versioned service forms are permissioned and audited', async () => {
  const publicCatalog = await call('/services');
  assert.equal(publicCatalog.status, 200);
  const publicItems = (publicCatalog.body as { items: Array<Record<string, unknown>> }).items;
  assert.ok(publicItems.some((service) => service.name === 'PAN card services'));
  assert.ok(publicItems.every((service) => !('costPaise' in service)));

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const panService = publicItems.find((service) => service.name === 'PAN card services');
  const publishedForm = await call(`/services/${String(panService?._id)}/form`);
  assert.equal(publishedForm.status, 200);
  assert.equal((publishedForm.body as { version: number }).version, 1);
  assert.equal((await call('/services/not-a-published-service/form')).status, 404);

  localStorage.removeItem('franchise-crm-demo-user');
  assert.equal((await call('/admin/services')).status, 401);
  assert.equal((await call('/admin/forms')).status, 401);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/admin/services')).status, 403);
  assert.equal((await call('/admin/forms')).status, 403);
  localStorage.setItem('franchise-crm-demo-user', '64a700000000000000000002');
  assert.equal((await call('/admin/services')).status, 403);
  assert.equal((await call('/admin/forms')).status, 403);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const adminServices = await call('/admin/services');
  assert.equal(adminServices.status, 200);
  const services = (adminServices.body as { items: Array<{ _id: string; name: string }> }).items;
  const pan = services.find((service) => service.name === 'PAN card services');
  assert.ok(pan);

  const invalidService = await call('/admin/services', 'POST', {
    name: 'Bad cost',
    category: 'Citizen services',
    basePricePaise: 10,
    costPaise: 20,
    gstRateBps: 1800,
    requiredDocuments: ['PAN'],
    turnaroundHours: 24,
    active: true,
  });
  assert.equal(invalidService.status, 400);
  const createdService = await call('/admin/services', 'POST', {
    key: 'demo_certificate',
    name: 'Demo certificate help',
    category: 'Citizen services',
    basePricePaise: 125_000,
    costPaise: 80_000,
    gstRateBps: 1800,
    requiredDocuments: ['Identity proof', 'Address proof'],
    turnaroundHours: 48,
    active: true,
  });
  assert.equal(createdService.status, 201);
  const createdId = (createdService.body as { service: { _id: string } }).service._id;
  const createdServiceForms = (
    (await call('/admin/forms')).body as { items: Array<{ serviceId: string }> }
  ).items.filter((form) => form.serviceId === createdId);
  assert.equal(createdServiceForms.length, 1, 'new services start with one form version');

  const disabled = await call(`/admin/services/${createdId}`, 'PATCH', { active: false });
  assert.equal(disabled.status, 200);
  const publicAfterDisable = await call('/services');
  assert.ok(
    !(publicAfterDisable.body as { items: Array<{ _id: string }> }).items.some(
      (service) => service._id === createdId,
    ),
  );

  const formList = await call('/admin/forms');
  assert.equal(formList.status, 200);
  const forms = (formList.body as { items: Array<{ serviceId: string }> }).items;
  assert.ok(forms.some((form) => form.serviceId === pan?._id));
  const badForm = await call(`/admin/forms/${pan?._id}`, 'PUT', {
    fields: [
      { key: 'customer_name', label: 'Name', type: 'text', required: true },
      { key: 'customer_name', label: 'Again', type: 'email', required: false },
    ],
  });
  assert.equal(badForm.status, 400);
  const formUpdate = await call(`/admin/forms/${pan?._id}`, 'PUT', {
    expectedVersion: 1,
    fields: [
      { key: 'pan_number', label: 'PAN number', type: 'text', required: true },
      { key: 'date_of_birth', label: 'Date of birth', type: 'date', required: true },
      {
        key: 'applicant_type',
        label: 'Applicant type',
        type: 'select',
        required: true,
        options: ['Individual', 'Business'],
      },
    ],
  });
  assert.equal(formUpdate.status, 200);
  assert.equal((formUpdate.body as { version: number }).version, 2);
  assert.equal(
    (
      await call(`/admin/forms/${pan?._id}`, 'PUT', {
        expectedVersion: 1,
        fields: [{ key: 'customer_name', label: 'Name', type: 'text', required: true }],
      })
    ).status,
    409,
  );
  const savedForm = await call(`/admin/forms/${pan?._id}`);
  assert.equal(savedForm.status, 200);
  assert.equal((savedForm.body as { form: { fields: unknown[] } }).form.fields.length, 3);
  const audit = await call('/admin/audit');
  const actions = (audit.body as { items: Array<{ action: string }> }).items.map(
    (event) => event.action,
  );
  assert.ok(actions.includes('service.created'));
  assert.ok(actions.includes('service.updated'));
  assert.ok(actions.includes('service.form_saved'));
});

test('mock partner can create an order which debits integer paise and appends immutable history', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const services = await call('/services');
  const serviceId = (services.body as { items: Array<{ _id: string }> }).items[0]!._id;
  const created = await call('/orders', 'POST', {
    serviceId,
    customerName: 'Asha Kulkarni',
    amountPaise: 45_000,
  });
  assert.equal(created.status, 201);
  const order = (created.body as { order: { _id: string; amountPaise: number; status: string } })
    .order;
  assert.equal(order.amountPaise, 45_000);
  assert.equal(order.status, 'submitted');
  const ledger = await call('/partner/wallet/ledger');
  assert.ok(
    (ledger.body as { items: Array<{ referenceId: string; type: string }> }).items.some(
      (entry) => entry.referenceId === order._id && entry.type === 'debit',
    ),
  );
  assert.equal(
    (await call(`/orders/${order._id}/status`, 'PUT', { status: 'completed' })).status,
    403,
  );
});

test('partner order list includes a newly submitted order and keeps the partner scope', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const services = await call('/services');
  const serviceId = (services.body as { items: Array<{ _id: string }> }).items[0]!._id;
  const created = await call('/orders', 'POST', {
    serviceId,
    customerName: 'A2 Scoped Customer',
    amountPaise: 45_000,
  });
  assert.equal(created.status, 201);
  const id = (created.body as { order: { _id: string } }).order._id;
  const list = await call('/orders?pageSize=200');
  assert.ok((list.body as { items: Array<{ _id: string }> }).items.some((item) => item._id === id));

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  const otherPartnerList = await call('/orders?pageSize=200');
  assert.ok(
    !(otherPartnerList.body as { items: Array<{ _id: string }> }).items.some(
      (item) => item._id === id,
    ),
  );
});

test('master distributor invitations are limited to the next tier', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const identity = await call('/auth/me');
  assert.equal(
    (identity.body as { user: { partner: { tier: string } } }).user.partner.tier,
    'master_distributor',
  );
  const invited = await call('/partner/invites', 'POST', {
    businessName: 'A2 Invitation Regression',
    ownerName: 'Anika Rao',
    email: 'a2.invite@example.demo',
    mobile: '+91 98765 10002',
    tier: 'distributor',
  });
  assert.equal(invited.status, 201);
});

test('order details include the timeline and remain invisible outside the partner subtree', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const ownList = await call('/orders?pageSize=1');
  const orderId = (ownList.body as { items: Array<{ _id: string }> }).items[0]!._id;
  const ownDetail = await call(`/orders/${orderId}`);
  assert.equal(ownDetail.status, 200);
  assert.ok((ownDetail.body as { events: unknown[] }).events.length > 0);
  assert.ok(Array.isArray((ownDetail.body as { documents: unknown[] }).documents));

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal((await call(`/orders/${orderId}`)).status, 404);
  localStorage.removeItem('franchise-crm-demo-user');
  assert.equal((await call(`/orders/${orderId}`)).status, 401);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  assert.equal((await call(`/orders/${orderId}`)).status, 200);
});

test('admin transitions an order only through the roadmap lifecycle and audits the action', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const services = await call('/services');
  const serviceId = (services.body as { items: Array<{ _id: string }> }).items[0]!._id;
  const created = await call('/orders', 'POST', { serviceId, amountPaise: 45_000 });
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const id = (created.body as { order: { _id: string } }).order._id;
  assert.equal((await call(`/orders/${id}/status`, 'PUT', { status: 'completed' })).status, 409);
  assert.equal((await call(`/orders/${id}/status`, 'PUT', { status: 'assigned' })).status, 200);
  const audit = await call('/admin/audit');
  assert.ok(
    (audit.body as { items: Array<{ action: string; entityId: string }> }).items.some(
      (item) => item.action === 'order.status_changed' && item.entityId === id,
    ),
  );
});

test('mock partner network is scoped to its own hierarchy', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000001');
  const network = await call('/partner/network');
  assert.equal(network.status, 200);
  assert.ok(
    (network.body as { items: Array<{ id: string }> }).items.every(
      (partner) => partner.id !== '64a100000000000000000003',
    ),
  );
});

test('seed fixtures match shared Mongo record schemas and roadmap counts', () => {
  assert.equal(demoLoginUsers.filter((user) => user.kind === 'admin').length, 6);
  assert.equal(demoPartners.filter((partner) => partner.tier === 'master_distributor').length, 2);
  assert.equal(demoPartners.filter((partner) => partner.tier === 'distributor').length, 6);
  assert.equal(demoPartners.filter((partner) => partner.tier === 'retailer').length, 25);
  assert.equal(demoOrders.length, 150);
  assert.equal(demoLedger.length, 99);
  for (const item of demoPartners)
    PartnerSchema.parse({
      ...item,
      _id: item.id,
      legalName: item.businessName,
      ownerUserId: demoLoginUsers[0]!.id,
      pin: '411001',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-25T00:00:00.000Z',
      path: [],
    });
  for (const item of demoOrders) OrderSchema.parse(item);
  for (const item of demoWallets) WalletSchema.parse(item);
  for (const item of demoLedger) LedgerEntrySchema.parse(item);
  for (const item of demoServices) ServiceSchema.parse(item);
  for (const item of demoPayouts) PayoutSchema.parse(item);
  for (const item of demoTickets) TicketSchema.parse(item);
  for (const item of demoCustomers) CustomerSchema.parse(item);
  for (const item of demoOrderEvents) OrderEventSchema.parse(item);
  for (const item of demoNotifications) NotificationSchema.parse(item);
  for (const item of demoAudit) AuditRecordSchema.parse(item);
  for (const item of demoDocuments)
    KycDocumentSchema.parse({
      _id: item.id,
      ownerType: 'partner',
      ownerId: demoPartners[0]!.id,
      docType: item.docType,
      objectKey: `private/${item.id}`,
      contentType: item.contentType,
      sizeBytes: item.sizeBytes,
      status: item.status,
      expiresAt: item.expiresAt ?? null,
      createdAt: '2026-11-20T10:00:00.000Z',
    });
  assert.ok(demoApplications.length >= 3);
});

test('approved wallet top-ups update balance through a new ledger credit and audit record', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const original = ((await call('/partner/wallet')).body as { wallet: { balancePaise: number } })
    .wallet.balancePaise;
  const form = new FormData();
  form.set('amountPaise', '80000');
  form.set('paymentDate', '2026-11-26');
  form.set('reference', 'BANK-TEST-1');
  form.set('file', new File(['proof'], 'bank-proof.pdf', { type: 'application/pdf' }));
  const requestedResponse = await mockApiFetch('http://demo.local/api/v1/partner/wallet/topups', {
    method: 'POST',
    body: form,
  });
  const requested = {
    status: requestedResponse.status,
    body: (await requestedResponse.json()) as Record<string, unknown>,
  };
  assert.equal(requested.status, 201);
  const requestedTopup = (
    requested.body as {
      topup: {
        id: string;
        proof: {
          name: string;
          contentType: string;
          sizeBytes: number;
          objectKey: string;
          visibility: string;
        };
      };
    }
  ).topup;
  assert.deepEqual(requestedTopup.proof, {
    name: 'bank-proof.pdf',
    contentType: 'application/pdf',
    sizeBytes: 5,
    objectKey: requestedTopup.proof.objectKey,
    visibility: 'private',
  });
  assert.ok(requestedTopup.proof.objectKey.startsWith('private/demo/topups/'));
  assert.equal('url' in requestedTopup.proof, false);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const topups = await call('/admin/wallet/topups');
  const topupId = requestedTopup.id;
  const pending = (
    topups.body as {
      items: Array<{ id: string; paymentDate: string; proof: { visibility: string } }>;
    }
  ).items.find((item) => item.id === topupId)!;
  assert.equal(pending.paymentDate, '2026-11-26');
  assert.equal(pending.proof.visibility, 'private');
  assert.equal((await call(`/admin/wallet/topups/${pending.id}/approve`, 'POST')).status, 201);
  assert.equal((await call(`/admin/wallet/topups/${pending.id}/approve`, 'POST')).status, 200);
  const approvalAudit = (await call('/admin/audit')).body as {
    items: Array<{ action: string; entityId: string }>;
  };
  assert.ok(
    approvalAudit.items.some(
      (event) => event.action === 'wallet.topup_approved' && event.entityId === pending.id,
    ),
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal(
    ((await call('/partner/wallet')).body as { wallet: { balancePaise: number } }).wallet
      .balancePaise,
    original + 80_000,
  );
  const ledger = await call('/partner/wallet/ledger');
  assert.equal(
    (ledger.body as { items: Array<{ referenceId: string }> }).items.filter(
      (entry) => entry.referenceId === pending.id,
    ).length,
    1,
  );
  assert.ok(
    (ledger.body as { items: Array<{ referenceId: string; type: string }> }).items.some(
      (entry) => entry.referenceId === pending.id && entry.type === 'credit',
    ),
  );
});

test('wallet top-ups require a valid private proof and rejection reason', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const missingProof = new FormData();
  missingProof.set('amountPaise', '50000');
  missingProof.set('paymentDate', '2026-11-26');
  missingProof.set('reference', 'BANK-NO-PROOF');
  const missingProofResponse = await mockApiFetch(
    'http://demo.local/api/v1/partner/wallet/topups',
    {
      method: 'POST',
      body: missingProof,
    },
  );
  assert.equal(missingProofResponse.status, 400);

  const badProof = new FormData();
  badProof.set('amountPaise', '50000');
  badProof.set('paymentDate', '2026-11-26');
  badProof.set('reference', 'BANK-BAD-TYPE');
  badProof.set('file', new File(['script'], 'proof.html', { type: 'text/html' }));
  const badProofResponse = await mockApiFetch('http://demo.local/api/v1/partner/wallet/topups', {
    method: 'POST',
    body: badProof,
  });
  assert.equal(badProofResponse.status, 415);

  const oversized = new FormData();
  oversized.set('amountPaise', '50000');
  oversized.set('paymentDate', '2026-11-26');
  oversized.set('reference', 'BANK-TOO-LARGE');
  oversized.set(
    'file',
    new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'proof-too-large.pdf', {
      type: 'application/pdf',
    }),
  );
  const oversizedResponse = await mockApiFetch('http://demo.local/api/v1/partner/wallet/topups', {
    method: 'POST',
    body: oversized,
  });
  assert.equal(oversizedResponse.status, 413);

  const valid = new FormData();
  valid.set('amountPaise', '50000');
  valid.set('paymentDate', '2026-11-26');
  valid.set('reference', 'BANK-REJECT');
  valid.set('file', new File(['proof'], 'proof.png', { type: 'image/png' }));
  const created = await mockApiFetch('http://demo.local/api/v1/partner/wallet/topups', {
    method: 'POST',
    body: valid,
  });
  const body = (await created.json()) as { topup: { id: string } };
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  assert.equal((await call(`/admin/wallet/topups/${body.topup.id}/reject`, 'POST')).status, 400);
  assert.equal(
    (
      await call(`/admin/wallet/topups/${body.topup.id}/reject`, 'POST', {
        reason: 'Bank reference could not be verified.',
      })
    ).status,
    201,
  );
  const rejectionAudit = (await call('/admin/audit')).body as {
    items: Array<{ action: string; entityId: string; metadata: { reason?: string } }>;
  };
  assert.ok(
    rejectionAudit.items.some(
      (event) =>
        event.action === 'wallet.topup_rejected' &&
        event.entityId === body.topup.id &&
        event.metadata.reason === 'Bank reference could not be verified.',
    ),
  );
});

test('admin wallet adjustments require permission, integer paise, and an audit reason', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const original = ((await call('/partner/wallet')).body as { wallet: { balancePaise: number } })
    .wallet.balancePaise;
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const partnerId = '64a100000000000000000003';
  const adjustment = await call('/admin/ledger/adjustments', 'POST', {
    partnerId,
    amountPaise: 12_345,
    reason: 'Correct an independently verified bank credit.',
  });
  assert.equal(adjustment.status, 201);
  const audit = (await call('/admin/audit')).body as {
    items: Array<{
      action: string;
      entityId: string;
      metadata: { amountPaise?: number; reason?: string };
    }>;
  };
  assert.ok(
    audit.items.some(
      (event) =>
        event.action === 'wallet.adjusted' &&
        event.entityId === partnerId &&
        event.metadata.amountPaise === 12_345 &&
        event.metadata.reason === 'Correct an independently verified bank credit.',
    ),
  );
  const ledger = await call('/admin/ledger?search=independently%20verified');
  assert.ok(
    (ledger.body as { items: Array<{ partnerId: string; description: string }> }).items.some(
      (item) => item.partnerId === partnerId && item.description.includes('independently verified'),
    ),
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal(
    ((await call('/partner/wallet')).body as { wallet: { balancePaise: number } }).wallet
      .balancePaise,
    original + 12_345,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a900000000000000000001');
  assert.equal(
    (
      await call('/admin/ledger/adjustments', 'POST', {
        partnerId,
        amountPaise: 100,
        reason: 'Not permitted',
      })
    ).status,
    403,
  );
});

test('admin workspace mock endpoints expose operations data and persist audited settings/content', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const [orders, commissions, ledger, payouts, tickets, roles, content] = await Promise.all([
    call('/admin/orders'),
    call('/admin/commissions'),
    call('/admin/ledger'),
    call('/admin/payouts'),
    call('/admin/tickets'),
    call('/admin/roles?kind=admin'),
    call('/admin/content'),
  ]);
  assert.equal((orders.body as { total: number }).total, 150);
  assert.ok((commissions.body as { items: unknown[] }).items.length > 0);
  assert.ok((ledger.body as { items: unknown[] }).items.length > 0);
  assert.ok((payouts.body as { items: unknown[] }).items.length > 0);
  assert.ok((tickets.body as { items: unknown[] }).items.length > 0);
  assert.equal((roles.body as unknown as unknown[]).length, 6);
  assert.ok((content.body as { items: unknown[] }).items.length > 0);
  assert.equal(
    (
      await call('/admin/content', 'POST', {
        title: 'Holiday hours',
        body: 'Support closes at 4 PM.',
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await call('/admin/settings', 'PUT', {
        gstin: '27AABCS1234F1Z5',
        gstRateBps: 1800,
        intraState: true,
        invoicePrefix: 'SN',
      })
    ).status,
    200,
  );
  const audit = await call('/admin/audit');
  const actions = (audit.body as { items: Array<{ action: string }> }).items.map(
    (item) => item.action,
  );
  assert.ok(actions.includes('content.notice_published'));
  assert.ok(actions.includes('settings.updated'));
  assert.equal(
    (await call('/admin/settings', 'PUT', { gstin: 'invalid', gstRateBps: 1800 })).status,
    400,
  );
});

test('A12 admins can manage seeded learning, marketing, and announcement content consumed by partners', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const initial = (await call('/admin/content')).body as {
    items: Array<{
      id: string;
      type: string;
      title: string;
      body: string;
      status: string;
      courseId?: string;
      fileName?: string;
    }>;
  };
  assert.ok(initial.items.some((item) => item.type === 'lesson' && item.courseId === 'onboarding'));
  assert.ok(initial.items.some((item) => item.type === 'marketing'));
  assert.ok(initial.items.some((item) => item.type === 'announcement'));
  const lesson = initial.items.find(
    (item) => item.type === 'lesson' && item.courseId === 'onboarding',
  )!;
  assert.equal(
    (
      await call(`/admin/content/${lesson.id}`, 'PUT', {
        title: 'Partner conversation basics',
        body: 'Capture customer needs and consent before follow-up.',
        status: 'published',
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call('/admin/content', 'POST', {
        type: 'announcement',
        title: '   ',
        body: 'Missing a title.',
      })
    ).status,
    400,
  );

  const created = await call('/admin/content', 'POST', {
    type: 'marketing',
    title: 'A12 Outreach Card',
    body: 'A clear partner approved message.',
    fileName: 'a12-outreach.txt',
    status: 'draft',
  });
  assert.equal(created.status, 201);
  const newItem = (created.body as { item: { id: string; type: string; status: string } }).item;
  assert.equal(newItem.type, 'marketing');
  assert.equal(newItem.status, 'draft');

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const draftContent = (await call('/partner/learning/content')).body as {
    items: Array<{ id: string }>;
  };
  assert.ok(!draftContent.items.some((item) => item.id === newItem.id));
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');

  assert.equal(
    (
      await call(`/admin/content/${newItem.id}`, 'PUT', {
        title: 'A12 Approved Outreach Card',
        body: 'Use this reviewed message with customers.',
        fileName: 'a12-approved-outreach.txt',
        status: 'published',
      })
    ).status,
    200,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const partnerContent = await call('/partner/learning/content');
  assert.equal(partnerContent.status, 200);
  const published = (partnerContent.body as { items: Array<{ id: string; title: string }> }).items;
  assert.ok(published.some((item) => item.id === newItem.id));
  assert.ok(published.some((item) => item.title === 'Partner conversation basics'));
  assert.ok(!published.some((item) => item.title === 'November settlement window'));

  assert.equal(
    (
      await call('/admin/content', 'POST', {
        type: 'announcement',
        title: 'No access',
        body: 'Partner cannot publish admin content.',
      })
    ).status,
    403,
  );
  assert.equal((await call('/admin/content')).status, 403);
  assert.equal(
    (
      await call(`/admin/content/${newItem.id}`, 'PUT', {
        title: '',
        body: '',
        status: 'published',
      })
    ).status,
    403,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const audit = (await call('/admin/audit')).body as {
    items: Array<{ action: string; entityId: string }>;
  };
  assert.ok(
    audit.items.some((item) => item.action === 'content.created' && item.entityId === newItem.id),
  );
  assert.ok(
    audit.items.some((item) => item.action === 'content.updated' && item.entityId === newItem.id),
  );
});

test('admin catalogue, commission, support, payout, and private order document actions persist and audit', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const services = (await call('/services')).body as { items: Array<{ _id: string }> };
  const serviceId = services.items[0]!._id;
  assert.equal(
    (
      await call(`/admin/services/${serviceId}`, 'PATCH', {
        basePricePaise: 51_000,
        gstRateBps: 1800,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call('/admin/commissions/rules', 'PUT', {
        items: [{ tier: 'retailer', basisPoints: 225 }],
      })
    ).status,
    200,
  );
  const tickets = (await call('/admin/tickets')).body as { items: Array<{ _id: string }> };
  assert.equal(
    (await call(`/admin/tickets/${tickets.items[0]!._id}`, 'PATCH', { status: 'resolved' })).status,
    200,
  );
  const payouts = (await call('/admin/payouts')).body as {
    items: Array<{ _id: string; status: string }>;
  };
  const batched = payouts.items.find((item) => item.status === 'batched')!;
  assert.equal(
    (await call(`/admin/payouts/${batched._id}/paid`, 'POST', { reference: 'UTR-ADMIN-0001' }))
      .status,
    201,
  );
  const orders = (await call('/admin/orders')).body as {
    items: Array<{ _id: string; status: string }>;
  };
  const unassigned = orders.items.find((item) => item.status === 'submitted')!;
  assert.equal((await call(`/admin/orders/${unassigned._id}/assign`, 'POST', {})).status, 200);
  const fileBody = new FormData();
  fileBody.set('file', new File(['demo'], 'decision.pdf', { type: 'application/pdf' }));
  const uploaded = await mockApiFetch(
    `http://demo.local/api/v1/orders/${unassigned._id}/documents`,
    {
      method: 'POST',
      body: fileBody,
    },
  );
  assert.equal(uploaded.status, 201);
  const attachment = (await uploaded.json()) as {
    attachment: { visibility: string; name: string };
  };
  assert.equal(attachment.attachment.visibility, 'private');
  assert.equal(attachment.attachment.name, 'decision.pdf');
  const detail = await call(`/orders/${unassigned._id}`);
  const documents = (detail.body as { documents: Array<Record<string, unknown>> }).documents;
  assert.equal(detail.status, 200);
  assert.equal(documents[0]?.visibility, 'private');
  assert.equal(documents[0]?.name, 'decision.pdf');
  assert.equal('url' in (documents[0] ?? {}), false);
  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  for (const action of [
    'service.pricing_updated',
    'commission.rules_updated',
    'ticket.status_changed',
    'payout.marked_paid',
    'order.assigned',
    'order.document_attached',
  ])
    assert.ok(
      audit.items.some((item) => item.action === action),
      `${action} should be audited`,
    );
});

test('A9 ticket conversations are permission checked, partner scoped, and audited', async () => {
  const partner = demoLoginUsers.find((item) => item.id === '64a100000000000000000002')!;
  const ownTicket = demoTickets.find((item) => item.partnerId === partner.partner!.id)!;
  const otherTicket = demoTickets.find((item) => item.partnerId !== partner.partner!.id)!;

  assert.equal((await call(`/partner/tickets/${ownTicket._id}`)).status, 401);
  localStorage.setItem('franchise-crm-demo-user', partner.id);

  const initial = await call(`/partner/tickets/${ownTicket._id}`);
  assert.equal(initial.status, 200);
  assert.equal((initial.body as { ticket: { _id: string } }).ticket._id, ownTicket._id);
  const initialMessageCount = (initial.body as { messages: unknown[] }).messages.length;
  assert.ok(initialMessageCount > 0);
  assert.equal((await call(`/partner/tickets/${otherTicket._id}`)).status, 404);
  assert.equal((await call('/admin/tickets')).status, 403);

  localStorage.setItem('franchise-crm-demo-user', '64a900000000000000000001');
  assert.equal((await call(`/partner/tickets/${ownTicket._id}`)).status, 403);
  assert.equal(
    (await call(`/partner/tickets/${ownTicket._id}/messages`, 'POST', { message: 'Need help.' }))
      .status,
    403,
  );

  localStorage.setItem('franchise-crm-demo-user', partner.id);
  const partnerReply = await call(`/partner/tickets/${ownTicket._id}/messages`, 'POST', {
    message: 'The payment is still pending. Can you check the reference?',
  });
  assert.equal(partnerReply.status, 201);
  assert.equal(
    (partnerReply.body as { message: { authorType: string } }).message.authorType,
    'partner',
  );
  assert.equal(
    (await call(`/partner/tickets/${ownTicket._id}/messages`, 'POST', { message: '  ' })).status,
    400,
  );

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  localStorage.setItem('franchise-crm-demo-user', '64a700000000000000000002');
  assert.equal((await call('/admin/tickets')).status, 403);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const adminDetail = await call(`/admin/tickets/${ownTicket._id}`);
  assert.equal(adminDetail.status, 200);
  assert.equal(
    (adminDetail.body as { messages: unknown[] }).messages.length,
    initialMessageCount + 1,
  );
  const adminReply = await call(`/admin/tickets/${ownTicket._id}/messages`, 'POST', {
    message: 'We have escalated the payment check with finance.',
  });
  assert.equal(adminReply.status, 201);
  assert.equal(
    (adminReply.body as { message: { authorType: string } }).message.authorType,
    'support',
  );
  assert.equal(
    (await call(`/admin/tickets/${ownTicket._id}`, 'PATCH', { status: 'in_progress' })).status,
    200,
  );
  assert.equal(
    (await call(`/admin/tickets/${ownTicket._id}`, 'PATCH', { status: 'unknown' })).status,
    400,
  );
  const finalDetail = await call(`/admin/tickets/${ownTicket._id}`);
  assert.equal((finalDetail.body as { ticket: { status: string } }).ticket.status, 'in_progress');
  assert.equal(
    (finalDetail.body as { messages: unknown[] }).messages.length,
    initialMessageCount + 2,
  );

  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  assert.ok(audit.items.filter((item) => item.action === 'ticket.message_added').length >= 2);
  assert.ok(audit.items.some((item) => item.action === 'ticket.status_changed'));
});

test('A8 commission statement and payout requests are scoped, permission checked, and bounded by payable commission', async () => {
  assert.equal((await call('/partner/commissions')).status, 401);
  assert.equal((await call('/partner/payouts')).status, 401);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const commissionResponse = await call('/partner/commissions');
  assert.equal(commissionResponse.status, 200);
  const commissions = (commissionResponse.body as { items: Array<{ partnerId: string }> }).items;
  assert.ok(commissions.length > 0);
  assert.ok(commissions.every((item) => item.partnerId === '64a100000000000000000003'));
  const payoutResponse = await call('/partner/payouts');
  assert.equal(payoutResponse.status, 200);
  const originalCount = (payoutResponse.body as { items: unknown[] }).items.length;

  assert.equal(
    (await call('/partner/payouts', 'POST', { amountPaise: 1.5 })).status,
    400,
    'payout amount must be integer paise',
  );
  assert.equal(
    (await call('/partner/payouts', 'POST', { amountPaise: 1_000 })).status,
    400,
    'payout amount must meet the configured minimum',
  );
  assert.equal(
    (await call('/partner/payouts', 'POST', { amountPaise: 13_000 })).status,
    409,
    'request must not exceed the available commission balance',
  );
  const request = await call('/partner/payouts', 'POST', { amountPaise: 5_000 });
  assert.equal(request.status, 201);
  assert.equal(
    (request.body as { payout: { partnerId: string; status: string } }).payout.partnerId,
    '64a100000000000000000003',
  );
  assert.equal((request.body as { payout: { status: string } }).payout.status, 'requested');
  assert.equal(
    ((await call('/partner/payouts')).body as { items: unknown[] }).items.length,
    originalCount + 1,
  );

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal((await call('/partner/payouts')).status, 200);
  assert.equal(
    ((await call('/partner/payouts')).body as { items: Array<{ partnerId: string }> }).items.some(
      (item) => item.partnerId === '64a100000000000000000003',
    ),
    false,
  );
  const staffId = demoLoginUsers.find((user) => !user.permissions.includes('payouts.read'))?.id;
  assert.ok(staffId);
  localStorage.setItem('franchise-crm-demo-user', staffId);
  assert.equal((await call('/partner/payouts', 'POST', { amountPaise: 25_000 })).status, 403);
});

test('A8 admin previews commission and batches requested payouts before bank-reference settlement', async () => {
  assert.equal((await call('/admin/commissions')).status, 401);
  assert.equal((await call('/admin/payouts/batch', 'POST', { payoutIds: [] })).status, 401);
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/admin/commissions')).status, 403);
  assert.equal((await call('/admin/commissions/rules')).status, 403);
  assert.equal((await call('/admin/payouts/settings')).status, 403);
  assert.equal((await call('/admin/payouts/batch', 'POST', { payoutIds: [] })).status, 403);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  assert.equal(
    ((await call('/admin/payouts/settings')).body as { minimumPayoutPaise: number })
      .minimumPayoutPaise,
    5_000,
  );
  assert.equal(
    (await call('/admin/payouts/settings', 'PUT', { minimumPayoutPaise: 0 })).status,
    400,
  );
  assert.equal(
    (await call('/admin/payouts/settings', 'PUT', { minimumPayoutPaise: 7_500 })).status,
    200,
  );
  const seededRules = (await call('/admin/commissions/rules')).body as {
    items: Array<Record<string, unknown>>;
  };
  assert.equal(
    (await call('/admin/commissions/rules', 'PUT', { items: seededRules.items })).status,
    200,
  );
  const preview = await call('/admin/commissions/preview', 'POST', {
    tier: 'master_distributor',
    servicePricePaise: 500_000,
  });
  assert.equal(preview.status, 200);
  assert.equal(
    (preview.body as { amountPaise: number }).amountPaise,
    30_000,
    'preview uses integer-paise calculation from the seeded tier rate',
  );
  const defaultFallbackPreview = await call('/admin/commissions/preview', 'POST', {
    tier: 'master_distributor',
    serviceId: 'unmatched-service',
    planId: 'unmatched-plan',
    servicePricePaise: 500_000,
  });
  assert.equal((defaultFallbackPreview.body as { amountPaise: number }).amountPaise, 30_000);

  const service = ((await call('/services')).body as { items: Array<{ _id: string }> }).items[0]!;
  const plan = (
    (await call('/admin/plans')).body as { items: Array<{ id?: string; _id?: string }> }
  ).items[0]!;
  const planId = String(plan.id ?? plan._id);
  assert.equal(
    (
      await call('/admin/commissions/rules', 'PUT', {
        items: [
          { tier: 'master_distributor', basisPoints: 600 },
          { tier: 'master_distributor', serviceId: service._id, basisPoints: 700 },
          { tier: 'master_distributor', planId, basisPoints: 800 },
          {
            tier: 'master_distributor',
            serviceId: service._id,
            planId,
            basisPoints: 900,
            updatedAt: '2026-11-20T00:00:00.000Z',
          },
          {
            tier: 'master_distributor',
            serviceId: service._id,
            planId,
            basisPoints: 1200,
            updatedAt: '2026-11-27T00:00:00.000Z',
          },
          {
            tier: 'master_distributor',
            serviceId: service._id,
            planId,
            uplineLevel: 1,
            basisPoints: 1000,
            updatedAt: '2026-11-26T00:00:00.000Z',
          },
        ],
      })
    ).status,
    200,
  );
  const specificPreview = await call('/admin/commissions/preview', 'POST', {
    tier: 'master_distributor',
    serviceId: service._id,
    planId,
    uplineLevel: 1,
    servicePricePaise: 500_000,
  });
  assert.equal((specificPreview.body as { basisPoints: number }).basisPoints, 1000);
  assert.equal((specificPreview.body as { amountPaise: number }).amountPaise, 50_000);
  assert.equal(
    (
      await call('/admin/commissions/rules', 'PUT', {
        items: [
          {
            tier: 'retailer',
            serviceId: service._id,
            planId,
            calculationType: 'flat',
            flatAmountPaise: 12_000,
            basisPoints: 0,
          },
        ],
      })
    ).status,
    200,
  );
  const flatPreview = await call('/admin/commissions/preview', 'POST', {
    tier: 'retailer',
    serviceId: service._id,
    planId,
    servicePricePaise: 500_000,
  });
  assert.equal((flatPreview.body as { amountPaise: number }).amountPaise, 12_000);

  const requested = demoPayouts.find((item) => item.status === 'requested');
  assert.ok(requested);
  const invalidBatch = await call('/admin/payouts/batch', 'POST', { payoutIds: [] });
  assert.equal(invalidBatch.status, 400);
  const batch = await call('/admin/payouts/batch', 'POST', { payoutIds: [requested._id] });
  assert.equal(batch.status, 201);
  const payoutId = (batch.body as { payouts: Array<{ _id: string; status: string }> }).payouts[0]!
    ._id;
  assert.equal(
    (batch.body as { payouts: Array<{ status: string }> }).payouts[0]!.status,
    'batched',
  );
  const exportResponse = await mockApiFetch(
    `http://demo.local/api/v1/admin/payouts/batches/${String((batch.body as { batchId: string }).batchId)}/export`,
  );
  assert.equal(exportResponse.status, 200);
  assert.match(exportResponse.headers.get('content-type') ?? '', /text\/csv/);
  assert.match(
    await exportResponse.text(),
    /"partnerId","partnerName","amountPaise","status","reference"/,
  );
  assert.equal((await call(`/admin/payouts/${payoutId}/paid`, 'POST', {})).status, 400);
  const paid = await call(`/admin/payouts/${payoutId}/paid`, 'POST', { reference: 'UTR-A8-0001' });
  assert.equal(paid.status, 201);
  assert.equal(
    (await call(`/admin/payouts/${payoutId}/paid`, 'POST', { reference: 'UTR-A8-0001' })).status,
    409,
  );
  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  for (const action of ['payout.batch_created', 'payout.marked_paid'])
    assert.ok(
      audit.items.some((item) => item.action === action),
      `${action} should be audited`,
    );
});

test('partner mock flows scope team, customer, ticket, notice, and KYC actions and audit mutations/views', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  assert.equal((await call('/partner/notices')).status, 200);
  const member = await call('/partner/team', 'POST', {
    name: 'Nikhil Rao',
    email: 'nikhil@example.demo',
    staffPermissions: ['orders.read'],
  });
  assert.equal(member.status, 201);
  const createdCustomer = await call('/partner/customers', 'POST', {
    fullName: 'Sana Merchant',
    mobile: '+919876543219',
    consent: true,
  });
  assert.equal(createdCustomer.status, 201);
  const ticket = await call('/partner/tickets', 'POST', {
    subject: 'Need help with documents',
    message: 'Please confirm file types.',
    category: 'service',
  });
  assert.equal(ticket.status, 201);
  const createdTicket = (ticket.body as { ticket: { _id: string } }).ticket;
  const createdConversation = await call(`/partner/tickets/${createdTicket._id}`);
  assert.equal(createdConversation.status, 200);
  assert.equal(
    (createdConversation.body as { messages: Array<{ body: string }> }).messages[0]?.body,
    'Please confirm file types.',
  );
  assert.equal(
    (await call('/partner/customers', 'POST', { fullName: 'No consent', mobile: '+919876543218' }))
      .status,
    400,
  );

  const upload = new FormData();
  upload.set('ownerType', 'partner');
  upload.set(
    'ownerId',
    demoLoginUsers.find((item) => item.id === '64a100000000000000000002')!.partner!.id,
  );
  upload.set('docType', 'identity_proof');
  upload.set('file', new File(['proof'], 'identity.pdf', { type: 'application/pdf' }));
  const uploaded = await mockApiFetch('http://demo.local/api/v1/files/kyc', {
    method: 'POST',
    body: upload,
  });
  assert.equal(uploaded.status, 201);
  const documentId = ((await uploaded.json()) as { documentId: string }).documentId;
  const downloaded = await mockApiFetch(`http://demo.local/api/v1/files/kyc/${documentId}`);
  assert.equal(downloaded.status, 200);

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal(
    (
      await call('/partner/team', 'POST', {
        name: 'No authority',
        email: 'denied@example.demo',
        staffPermissions: ['orders.read'],
      })
    ).status,
    403,
  );
  assert.equal(
    (await mockApiFetch(`http://demo.local/api/v1/files/kyc/${documentId}`)).status,
    404,
  );

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  for (const action of [
    'partner.staff_invited',
    'customer.created',
    'ticket.created',
    'kyc.document_uploaded',
    'kyc.document_viewed',
  ])
    assert.ok(
      audit.items.some((item) => item.action === action),
      `${action} should be audited`,
    );
});

test('A13 partner network reports scoped order performance for the authorized downline', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const response = await call('/partner/network');
  assert.equal(response.status, 200);
  const result = response.body as {
    items: Array<{ id: string }>;
    performance: { orderCount: number; completedCount: number; grossOrderValuePaise: number };
  };
  const visibleIds = new Set([
    demoLoginUsers.find((user) => user.id === '64a100000000000000000002')!.partner!.id,
    ...result.items.map((item) => item.id),
  ]);
  const visibleOrders = demoOrders.filter((order) => visibleIds.has(order.partnerId));
  assert.deepEqual(result.performance, {
    orderCount: visibleOrders.length,
    completedCount: visibleOrders.filter((order) => order.status === 'completed').length,
    grossOrderValuePaise: visibleOrders.reduce((sum, order) => sum + order.totalPaise, 0),
  });
  assert.equal((await call('/partner/network')).status, 200);
  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal((await call('/partner/network')).status, 403);
});

test('A13 partner profile updates business, masked bank and 2FA settings with audit and validation', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const profile = await call('/partner/profile');
  assert.equal(profile.status, 200);
  const partnerId = demoLoginUsers.find((user) => user.id === '64a100000000000000000002')!.partner!
    .id;
  const updated = await call('/partner/profile', 'PATCH', {
    businessName: 'Updated Demo Services',
    ownerName: 'Aarav Demo',
    email: 'aarav.updated@example.demo',
    mobile: '+919876543210',
    city: 'Pune',
    state: 'Maharashtra',
    pin: '411001',
    gstin: '27AABCS1234F1Z5',
  });
  assert.equal(updated.status, 200);
  const bank = await call('/partner/profile/bank', 'PATCH', {
    accountHolder: 'Aarav Demo',
    accountNumber: '123456789012',
    ifsc: 'HDFC0001234',
  });
  assert.equal(bank.status, 200);
  assert.equal((bank.body as { bank: { accountNumber: string } }).bank.accountNumber, '•••• 9012');
  assert.equal(JSON.stringify(bank.body).includes('123456789012'), false);
  assert.equal(localStorage.getItem('franchise-crm-demo-store')?.includes('123456789012'), false);
  assert.equal(
    (
      await call('/partner/profile/bank', 'PATCH', {
        accountHolder: 'Aarav Demo',
        accountNumber: '123',
        ifsc: 'invalid',
      })
    ).status,
    400,
  );
  const twoFactor = await call('/partner/profile/2fa', 'POST', { enabled: true });
  assert.equal(twoFactor.status, 201);
  const saved = await call('/partner/profile');
  assert.equal(
    (saved.body as { profile: { partnerId: string; twoFactorEnabled: boolean } }).profile.partnerId,
    partnerId,
  );
  assert.equal(
    (saved.body as { profile: { twoFactorEnabled: boolean } }).profile.twoFactorEnabled,
    true,
  );
  assert.equal(
    (saved.body as { profile: { bank: { accountNumber: string } } }).profile.bank.accountNumber,
    '•••• 9012',
  );
  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  const otherPartnerProfile = await call('/partner/profile');
  assert.equal(otherPartnerProfile.status, 200);
  assert.notEqual(
    (otherPartnerProfile.body as { profile: { partnerId: string } }).profile.partnerId,
    partnerId,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  for (const action of [
    'partner.profile_updated',
    'partner.bank_updated',
    'partner.two_factor_updated',
  ])
    assert.ok(
      audit.items.some((item) => item.action === action),
      `${action} should be audited`,
    );
});

test('A13 team permissions can be edited only by the owning partner manager', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const invited = await call('/partner/team', 'POST', {
    name: 'A13 Staff',
    email: 'a13.staff@example.demo',
    staffPermissions: ['orders.read'],
  });
  assert.equal(invited.status, 201);
  const memberId = (invited.body as { member: { _id: string } }).member._id;
  assert.equal(
    (
      await call(`/partner/team/${memberId}`, 'PATCH', {
        staffPermissions: ['orders.read', 'leads.read'],
      })
    ).status,
    200,
  );
  const updated = (await call('/partner/team')).body as {
    items: Array<{ _id: string; staffPermissions: string[] }>;
  };
  assert.deepEqual(updated.items.find((item) => item._id === memberId)?.staffPermissions, [
    'orders.read',
    'leads.read',
  ]);
  assert.equal(
    (await call(`/partner/team/${memberId}`, 'PATCH', { staffPermissions: ['admin_users.write'] }))
      .status,
    400,
  );
  assert.equal(
    (
      await call('/partner/team/64ab00000000000000000002', 'PATCH', {
        staffPermissions: ['orders.read'],
      })
    ).status,
    404,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal(
    (await call(`/partner/team/${memberId}`, 'PATCH', { staffPermissions: ['orders.read'] }))
      .status,
    403,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const audit = (await call('/admin/audit')).body as {
    items: Array<{ action: string; entityId: string }>;
  };
  assert.ok(
    audit.items.some(
      (item) => item.action === 'partner.staff_permissions_updated' && item.entityId === memberId,
    ),
  );
});

test('A14 public calculator returns only seeded tier-level illustrative rates without sign-in', async () => {
  const response = await call('/public/income-calculator');
  assert.equal(response.status, 200);
  const body = response.body as { rates: Record<string, number>; disclaimer: string };
  const rates = body.rates;
  assert.deepEqual(rates, { master_distributor: 600, distributor: 350, retailer: 200 });
  assert.match(body.disclaimer, /not a guarantee/i);
  assert.equal((await call('/public/income-calculator', 'POST', {})).status, 405);
});

test('partner leads, learning progress, and lead pages persist with permission, scope, and audit checks', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');

  const initialLeads = await call('/partner/leads');
  assert.equal(initialLeads.status, 200);
  assert.equal((initialLeads.body as { total: number }).total, 3);
  for (const lead of (initialLeads.body as { items: unknown[] }).items)
    PartnerLeadSchema.parse(lead);
  assert.equal(
    (
      await call('/partner/leads', 'POST', {
        name: 'Maya Nair',
        businessName: 'Nair Studio',
        mobile: '+919876541234',
        consent: false,
      })
    ).status,
    400,
  );
  const created = await call('/partner/leads', 'POST', {
    name: 'Maya Nair',
    businessName: 'Nair Studio',
    mobile: '+919876541234',
    source: 'Referral',
    consent: true,
  });
  assert.equal(created.status, 201);
  const leadId = (created.body as { lead: { _id: string } }).lead._id;
  PartnerLeadSchema.parse((created.body as { lead: unknown }).lead);
  assert.equal(
    (await call(`/partner/leads/${leadId}`, 'PATCH', { stage: 'contacted' })).status,
    200,
  );

  const createdPage = await call('/partner/lead-pages', 'POST', {
    title: 'GST support',
    headline: 'Get help with your GST registration',
    description: 'Share your details and we will explain the next steps.',
  });
  assert.equal(createdPage.status, 201);
  const page = (createdPage.body as { page: { _id: string; slug: string } }).page;
  PartnerLeadPageSchema.parse(page);
  assert.match(page.slug, /^gst-support-/);
  assert.equal((await call(`/public/lead-pages/${page.slug}`)).status, 404);
  assert.equal(
    (await call(`/partner/lead-pages/${page._id}`, 'PATCH', { status: 'published' })).status,
    200,
  );
  assert.equal((await call(`/public/lead-pages/${page.slug}`)).status, 200);
  assert.equal(
    (
      await call(`/public/lead-pages/${page.slug}/leads`, 'POST', {
        name: 'Public visitor',
        businessName: 'Visitor Trading',
        mobile: '+919800223344',
        consent: false,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(`/public/lead-pages/${page.slug}/leads`, 'POST', {
        name: 'Public visitor',
        businessName: 'Visitor Trading',
        mobile: '+919800223344',
        consent: true,
      })
    ).status,
    201,
  );

  const progress = await call('/partner/learning/progress', 'POST', { lessonId: 'documents' });
  assert.equal(progress.status, 201);
  assert.deepEqual((progress.body as { completed: string[] }).completed, ['documents']);
  LearningProgressSchema.parse({
    userId: '64a100000000000000000002',
    completed: (progress.body as { completed: string[] }).completed,
  });

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const auditActions = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  for (const expected of [
    'lead.created',
    'lead.stage_changed',
    'lead_page.created',
    'lead_page.published',
    'lead.public_enquiry_received',
    'learning.lesson_completed',
  ])
    assert.ok(auditActions.items.some((item) => item.action === expected));

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  const otherPartnerLeads = await call('/partner/leads');
  assert.equal(otherPartnerLeads.status, 200);
  assert.equal((otherPartnerLeads.body as { total: number }).total, 0);
  assert.equal(
    (await call(`/partner/leads/${leadId}`, 'PATCH', { stage: 'qualified' })).status,
    404,
  );
  assert.equal((await call('/partner/lead-pages')).status, 200);
  assert.equal(((await call('/partner/lead-pages')).body as { total: number }).total, 0);
});

test('customer details show scoped service history and reminders; consented leads can be followed up and converted once', async () => {
  assert.equal((await call('/partner/customers/64b100000000000000000001')).status, 401);
  assert.equal((await call('/partner/leads/seed/convert', 'POST', {})).status, 401);
  localStorage.setItem('franchise-crm-demo-user', '64a900000000000000000001');
  assert.equal((await call('/partner/customers/64b100000000000000000001')).status, 403);
  assert.equal(
    (
      await call('/partner/customers/64b100000000000000000001/reminders', 'POST', {
        title: 'Call',
        dueAt: '2027-01-01T10:00:00.000Z',
      })
    ).status,
    403,
  );
  assert.equal(
    (await call('/partner/leads/seed/follow-ups', 'POST', { note: 'Call', dueAt: '2027-01-01' }))
      .status,
    403,
  );
  assert.equal((await call('/partner/leads/seed/convert', 'POST', {})).status, 403);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const customers = (await call('/partner/customers')).body as {
    items: Array<{ _id: string; fullName: string }>;
  };
  const seeded = customers.items.find((customer) => customer.fullName === 'Asha Kulkarni');
  assert.ok(seeded);
  const customerDetail = await call(`/partner/customers/${seeded._id}`);
  assert.equal(customerDetail.status, 200);
  const detailBody = customerDetail.body as {
    customer: { _id: string };
    serviceHistory: Array<{ serviceName: string }>;
    reminders: unknown[];
  };
  assert.equal(detailBody.customer._id, seeded._id);
  assert.ok(detailBody.serviceHistory.some((entry) => entry.serviceName));
  const badReminder = await call(`/partner/customers/${seeded._id}/reminders`, 'POST', {
    title: 'Call customer',
    dueAt: 'not-a-date',
  });
  assert.equal(badReminder.status, 400);
  const reminder = await call(`/partner/customers/${seeded._id}/reminders`, 'POST', {
    title: 'Confirm documents',
    dueAt: '2027-01-05T10:00:00.000Z',
  });
  assert.equal(reminder.status, 201);
  assert.equal(
    (
      (await call(`/partner/customers/${seeded._id}`)).body as {
        reminders: Array<{ title: string }>;
      }
    ).reminders.some((item) => item.title === 'Confirm documents'),
    true,
  );

  const leadResponse = await call('/partner/leads', 'POST', {
    name: 'Asha Prospect',
    businessName: 'Prospect Studio',
    mobile: '+919800223355',
    source: 'Referral',
    consent: true,
  });
  assert.equal(leadResponse.status, 201);
  const leadId = (leadResponse.body as { lead: { _id: string } }).lead._id;
  assert.equal(
    (
      await call(`/partner/leads/${leadId}/follow-ups`, 'POST', {
        note: 'Call about documents',
        dueAt: 'not-a-date',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(`/partner/leads/${leadId}/follow-ups`, 'POST', {
        note: 'Call about documents',
        dueAt: '2027-01-06T10:00:00.000Z',
      })
    ).status,
    201,
  );
  assert.equal(
    (await call(`/partner/leads/${leadId}`, 'PATCH', { stage: 'contacted' })).status,
    200,
  );
  assert.equal(
    (await call(`/partner/leads/${leadId}`, 'PATCH', { stage: 'qualified' })).status,
    200,
  );
  const conversion = await call(`/partner/leads/${leadId}/convert`, 'POST', {});
  assert.equal(conversion.status, 201);
  const customer = (conversion.body as { customer: unknown }).customer;
  CustomerSchema.parse(customer);
  const secondConversion = await call(`/partner/leads/${leadId}/convert`, 'POST', {});
  assert.equal(secondConversion.status, 200);
  assert.equal(
    (secondConversion.body as { customer: { _id: string } }).customer._id,
    (customer as { _id: string })._id,
  );

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal((await call(`/partner/customers/${seeded._id}`)).status, 404);
  assert.equal(
    (
      await call(`/partner/customers/${seeded._id}/reminders`, 'POST', {
        title: 'Call',
        dueAt: '2027-01-05T10:00:00.000Z',
      })
    ).status,
    404,
  );
  assert.equal((await call(`/partner/leads/${leadId}/convert`, 'POST', {})).status, 404);
  assert.equal(
    (
      await call(`/partner/leads/${leadId}/follow-ups`, 'POST', {
        note: 'Call',
        dueAt: '2027-01-05T10:00:00.000Z',
      })
    ).status,
    404,
  );
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  const audit = (await call('/admin/audit')).body as { items: Array<{ action: string }> };
  for (const action of ['customer.reminder_created', 'lead.followup_scheduled', 'lead.converted'])
    assert.ok(
      audit.items.some((event) => event.action === action),
      `${action} should be audited`,
    );
});

test('seeded partner can create and advance a lead while unauthenticated sibling lead actions are denied', async () => {
  assert.equal((await call('/partner/leads', 'POST', { name: 'Before login' })).status, 401);
  assert.equal(
    (await call('/partner/leads/seed-lead', 'PATCH', { stage: 'contacted' })).status,
    401,
  );

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const created = await call('/partner/leads', 'POST', {
    name: 'Session Lead',
    businessName: 'Session Company',
    mobile: '+919811223346',
    source: 'Walk-in',
    consent: true,
  });
  assert.equal(created.status, 201);
  const id = (created.body as { lead: { _id: string } }).lead._id;
  assert.equal((await call(`/partner/leads/${id}`, 'PATCH', { stage: 'contacted' })).status, 200);
});

test('public lead capture silently discards honeypots, enforces consent and both rate limits, and assigns ownership', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const makePublishedPage = async (title: string) => {
    const created = await call('/partner/lead-pages', 'POST', {
      title,
      headline: `Talk to us about ${title}`,
      description: 'A partner can explain the available service steps.',
    });
    const page = (created.body as { page: { _id: string; slug: string } }).page;
    assert.equal(created.status, 201);
    assert.equal(
      (await call(`/partner/lead-pages/${page._id}`, 'PATCH', { status: 'published' })).status,
      200,
    );
    return page;
  };
  const first = await makePublishedPage('Rate test first');
  const second = await makePublishedPage('Rate test second');
  const third = await makePublishedPage('Rate test third');
  const fourth = await makePublishedPage('Rate test fourth');
  const payload = {
    name: 'Public visitor',
    businessName: 'Visitor Trading',
    mobile: '+919800223344',
    consent: true,
  };

  const before = ((await call('/partner/leads')).body as { total: number }).total;
  const trap = await call(`/public/lead-pages/${first.slug}/leads`, 'POST', {
    ...payload,
    website: 'https://spam.invalid',
  });
  assert.equal(trap.status, 201);
  assert.equal(((await call('/partner/leads')).body as { total: number }).total, before);
  assert.equal(
    (
      await call(`/public/lead-pages/${first.slug}/leads`, 'POST', {
        ...payload,
        consent: false,
      })
    ).status,
    400,
  );

  for (let index = 0; index < 3; index += 1) {
    const accepted = await call(`/public/lead-pages/${first.slug}/leads`, 'POST', payload, {
      'x-forwarded-for': `198.51.100.${index + 10}`,
    });
    assert.equal(accepted.status, 201);
  }
  const slugLimited = await call(`/public/lead-pages/${first.slug}/leads`, 'POST', payload, {
    'x-forwarded-for': '198.51.100.30',
  });
  assert.equal(slugLimited.status, 429);
  assert.equal(slugLimited.body.code, 'RATE_LIMITED');
  assert.equal(typeof slugLimited.body.message, 'string');

  const ip = '203.0.113.77';
  for (const page of [second, third, fourth])
    assert.equal(
      (
        await call(`/public/lead-pages/${page.slug}/leads`, 'POST', payload, {
          'x-forwarded-for': ip,
        })
      ).status,
      201,
    );
  const ipLimited = await call(`/public/lead-pages/${first.slug}/leads`, 'POST', payload, {
    'x-forwarded-for': ip,
  });
  assert.equal(ipLimited.status, 429);
  assert.equal(ipLimited.body.code, 'RATE_LIMITED');

  const ownerLeads = (await call('/partner/leads')).body as {
    items: Array<{ partnerId: string; source: string }>;
  };
  assert.ok(ownerLeads.items.some((lead) => lead.partnerId === '64a100000000000000000003'));
  assert.ok(ownerLeads.items.every((lead) => lead.partnerId === '64a100000000000000000003'));
});

test('lead lifecycle permits ordered stages, lost from any active stage, and terminal won/lost outcomes', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const createLead = async (name: string) => {
    const response = await call('/partner/leads', 'POST', {
      name,
      businessName: `${name} Trading`,
      mobile: '+919876541234',
      consent: true,
    });
    return (response.body as { lead: { _id: string } }).lead._id;
  };
  const advance = async (id: string, stage: string) =>
    call(`/partner/leads/${id}`, 'PATCH', { stage });

  const won = await createLead('Lead Won');
  assert.equal((await advance(won, 'qualified')).status, 409);
  assert.equal((await advance(won, 'contacted')).status, 200);
  assert.equal((await advance(won, 'qualified')).status, 200);
  assert.equal((await advance(won, 'won')).status, 200);
  assert.equal((await advance(won, 'lost')).status, 409);
  assert.equal((await advance(won, 'new')).status, 409);
  assert.equal((await advance(won, 'converted')).status, 400);

  const newLost = await createLead('Lead Lost New');
  const contactedLost = await createLead('Lead Lost Contacted');
  const qualifiedLost = await createLead('Lead Lost Qualified');
  assert.equal((await advance(newLost, 'lost')).status, 200);
  assert.equal((await advance(contactedLost, 'contacted')).status, 200);
  assert.equal((await advance(contactedLost, 'lost')).status, 200);
  assert.equal((await advance(qualifiedLost, 'contacted')).status, 200);
  assert.equal((await advance(qualifiedLost, 'qualified')).status, 200);
  assert.equal((await advance(qualifiedLost, 'lost')).status, 200);
  assert.equal((await advance(newLost, 'qualified')).status, 409);
});

test('partner staff without lead permissions receives 403 and other partner leads stay invisible', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a900000000000000000001');
  assert.equal((await call('/partner/leads')).status, 403);
  assert.equal((await call('/partner/lead-pages')).status, 403);

  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const ownLead = (await call('/partner/leads')).body as {
    items: Array<{ _id: string }>;
  };
  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal(
    (await call(`/partner/leads/${ownLead.items[0]!._id}`, 'PATCH', { stage: 'contacted' })).status,
    404,
  );
});

test('partner invoice clients, financial-year numbering, GST, history, and print data are persistent and scoped', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const clientResponse = await call('/partner/invoice-clients', 'POST', {
    name: 'Asha Kulkarni',
    businessName: 'Asha Design Studio',
    email: 'asha@example.demo',
    mobile: '+919876543210',
    state: 'Kerala',
    gstin: '',
  });
  assert.equal(clientResponse.status, 201);
  const client = (clientResponse.body as { client: unknown }).client;
  InvoiceClientSchema.parse(client);
  const clientId = (client as { _id: string })._id;
  const issue = () =>
    call('/partner/invoices', 'POST', {
      clientId,
      issueDate: '2026-04-10',
      lines: [
        {
          description: 'Registration assistance',
          quantity: 1,
          unitAmountPaise: 10001,
          gstRateBps: 1800,
        },
      ],
    });
  const invoices = await Promise.all([issue(), issue(), issue()]);
  assert.ok(invoices.every((invoice) => invoice.status === 201));
  const records = invoices.map((invoice) => {
    const record = (invoice.body as { invoice: unknown }).invoice;
    PartnerToolInvoiceSchema.parse(record);
    return record as {
      number: string;
      igstPaise: number;
      cgstPaise: number;
      sgstPaise: number;
      totalPaise: number;
    };
  });
  assert.deepEqual(records.map((record) => record.number).sort(), [
    'SN-MH-2048/2026-27/0001',
    'SN-MH-2048/2026-27/0002',
    'SN-MH-2048/2026-27/0003',
  ]);
  assert.ok(records.every((record) => record.igstPaise === 1800));
  assert.ok(records.every((record) => record.cgstPaise === 0 && record.sgstPaise === 0));
  assert.ok(records.every((record) => record.totalPaise === 11801));
  const localClientResponse = await call('/partner/invoice-clients', 'POST', {
    name: 'Anaya Deshmukh',
    businessName: 'Anaya Studio',
    email: '',
    mobile: '+919876543211',
    state: 'Maharashtra',
    gstin: '',
  });
  const localClientId = (localClientResponse.body as { client: { _id: string } }).client._id;
  const localIssue = (date: string) =>
    call('/partner/invoices', 'POST', {
      clientId: localClientId,
      issueDate: date,
      lines: [{ description: 'Tax filing', quantity: 1, unitAmountPaise: 10003, gstRateBps: 1800 }],
    });
  const localInvoice = await localIssue('2027-03-31');
  const localRecord = (
    localInvoice.body as {
      invoice: { number: string; cgstPaise: number; sgstPaise: number; igstPaise: number };
    }
  ).invoice;
  assert.equal(localRecord.number, 'SN-MH-2048/2026-27/0004');
  assert.equal(localRecord.cgstPaise, 900);
  assert.equal(localRecord.sgstPaise, 901);
  assert.equal(localRecord.igstPaise, 0);
  const nextYear = await localIssue('2027-04-01');
  assert.equal(
    (nextYear.body as { invoice: { number: string } }).invoice.number,
    'SN-MH-2048/2027-28/0001',
  );
  const history = await call('/partner/invoices');
  assert.equal((history.body as { total: number }).total, 5);
  assert.equal((await call('/partner/invoice-clients')).status, 200);

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  assert.equal(((await call('/partner/invoices')).body as { total: number }).total, 0);
  const otherClients = (await call('/partner/invoice-clients')).body as {
    items: Array<{ partnerId: string }>;
  };
  assert.ok(otherClients.items.length > 0);
  assert.ok(otherClients.items.every((item) => item.partnerId === '64a100000000000000000105'));
  const secondPartnerInvoice = await call('/partner/invoices', 'POST', {
    clientId: (otherClients.items[0] as unknown as { _id: string })._id,
    issueDate: '2026-04-10',
    lines: [{ description: 'Tax filing', quantity: 1, unitAmountPaise: 10001, gstRateBps: 1800 }],
  });
  assert.equal(secondPartnerInvoice.status, 201);
  assert.match(
    (secondPartnerInvoice.body as { invoice: { number: string } }).invoice.number,
    /^SN-MH-4085\/2026-27\/0001$/,
  );
});

test('learning quizzes persist scores per demo user and issue one printable certificate only after completion', async () => {
  localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  const before = await call('/partner/learning/progress');
  assert.equal((before.body as { certificateAvailable: boolean }).certificateAvailable, false);
  assert.equal((await call('/partner/learning/certificate', 'POST', {})).status, 409);
  for (const lessonId of ['onboarding', 'documents', 'wallet-orders'])
    assert.equal((await call('/partner/learning/progress', 'POST', { lessonId })).status, 201);
  const failedQuiz = await call('/partner/learning/quizzes/onboarding', 'POST', {
    answers: { consent: 'skip', followup: 'call' },
  });
  assert.equal(failedQuiz.status, 200);
  assert.equal((failedQuiz.body as { score: number }).score, 50);
  assert.equal((failedQuiz.body as { passed: boolean }).passed, false);
  const correctAnswers = [
    ['consent', 'ask'],
    ['followup', 'call'],
    ['documents', 'checklist'],
    ['identity', 'verify'],
    ['balance', 'ledger'],
    ['status', 'tracking'],
  ];
  for (const lessonId of ['onboarding', 'documents', 'wallet-orders']) {
    const answers = Object.fromEntries(
      correctAnswers.slice(
        lessonId === 'onboarding' ? 0 : lessonId === 'documents' ? 2 : 4,
        lessonId === 'onboarding' ? 2 : lessonId === 'documents' ? 4 : 6,
      ),
    );
    const result = await call(`/partner/learning/quizzes/${lessonId}`, 'POST', { answers });
    assert.equal(result.status, 200);
    assert.equal((result.body as { passed: boolean }).passed, true);
  }
  const progress = await call('/partner/learning/progress');
  const learning = progress.body as {
    quizScores: Array<{ score: number }>;
    certificateAvailable: boolean;
  };
  assert.equal(learning.quizScores.length, 3);
  assert.equal(learning.certificateAvailable, true);
  const issued = await call('/partner/learning/certificate', 'POST', {});
  assert.equal(issued.status, 201);
  assert.equal(
    (issued.body as { certificate: { printable: boolean } }).certificate.printable,
    true,
  );
  assert.equal((await call('/partner/learning/certificate', 'POST', {})).status, 409);

  localStorage.setItem('franchise-crm-demo-user', '64a800000000000000000002');
  const otherUser = await call('/partner/learning/progress');
  assert.deepEqual((otherUser.body as { completed: string[] }).completed, []);
  assert.equal((otherUser.body as { certificateAvailable: boolean }).certificateAvailable, false);
});
