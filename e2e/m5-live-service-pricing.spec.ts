import { expect, test } from '@playwright/test';

test('API mode saves service pricing as a draft and requires a separate approval', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  const serviceId = '64b000000000000000000001';
  await page.route('**/api/v1/admin/services', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            _id: serviceId,
            key: 'synthetic_service',
            name: 'SYNTHETIC-Service',
            category: 'SYNTHETIC-Category',
            description: '',
            basePricePaise: null,
            costPaise: null,
            gstRateBps: 0,
            requiredDocuments: [],
            turnaroundHours: 24,
            active: true,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    });
  });
  await page.route(`**/api/v1/admin/services/${serviceId}/pricing`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          pricingApproved: false,
          revision: 0,
          approvedBy: null,
          approvedAt: null,
        }),
      });
      return;
    }
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as {
        pricePaise: number;
        gstRateBps: number;
        taxTreatmentCode: string;
      };
      expect(body.pricePaise).toBe(125050);
      expect(body.gstRateBps).toBe(0);
      expect(body.taxTreatmentCode).toBe('SYNTHETIC_UNSET');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ pricingApproved: false, revision: 1 }),
      });
      return;
    }
    await route.fallback();
  });
  await page.route(`**/api/v1/admin/services/${serviceId}/pricing/approve`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pricingApproved: true, revision: 1 }),
    });
  });

  await page.goto('/admin/services');
  await page.getByRole('button', { name: 'Pricing approval' }).click();
  await page.getByLabel('Customer amount (₹)').fill('1250.50');
  await page.getByLabel('Owner-approved rate (basis points)').fill('0');
  await page.getByLabel('Opaque tax treatment code').fill('SYNTHETIC_UNSET');
  await page.getByRole('button', { name: 'Save unapproved pricing revision' }).click();
  await expect(page.getByRole('status')).toContainText('remains hidden until separately approved');
  await page.getByRole('button', { name: 'Approve pricing' }).click();
  await expect(
    page.getByText('Pricing approved for its effective date.', { exact: true }),
  ).toBeVisible();
});

test('API mode partner order form submits a draft without a price or wallet hold', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  const serviceId = '64b000000000000000000002';
  await page.route('**/api/v1/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          name: 'SYNTHETIC-Partner',
          permissions: ['orders.create'],
          partner: {
            id: '64b000000000000000000003',
            tier: 'retailer',
            status: 'active',
            businessName: 'SYNTHETIC-Partner Co',
          },
        },
      }),
    });
  });
  await page.route('**/api/v1/services', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            _id: serviceId,
            key: 'synthetic_service',
            name: 'SYNTHETIC-Service',
            category: 'SYNTHETIC-Category',
            active: true,
            priceConfigured: true,
            basePricePaise: 125050,
            gstRateBps: 0,
            requiredDocuments: [],
            turnaroundHours: 24,
          },
        ],
      }),
    });
  });
  await page.route('**/api/v1/partner/wallet', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ wallet: { balancePaise: 0, heldPaise: 0 } }),
    });
  });
  await page.route(`**/api/v1/services/${serviceId}/form`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        serviceId,
        serviceKey: 'synthetic_service',
        serviceName: 'SYNTHETIC-Service',
        category: 'SYNTHETIC-Category',
        version: 1,
        versionCount: 1,
        fields: [{ key: 'customer_name', label: 'Customer name', type: 'text', required: true }],
      }),
    });
  });
  let submitted: Record<string, unknown> | undefined;
  await page.route('**/api/v1/partner/orders/drafts', async (route) => {
    submitted = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id: '64b000000000000000000004', status: 'draft', totalPaise: null }),
    });
  });

  await page.goto('/partner/orders/new');
  await page.getByLabel('Customer name *').fill('SYNTHETIC Customer');
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('status')).toContainText('Nothing has been charged');
  expect(submitted).toMatchObject({
    serviceId,
    formVersion: 1,
    customer: { name: 'SYNTHETIC Customer' },
    answers: { customer_name: 'SYNTHETIC Customer' },
  });
  expect(submitted?.idempotencyKey).toEqual(expect.any(String));
  expect(submitted).not.toHaveProperty('totalPaise');
});
