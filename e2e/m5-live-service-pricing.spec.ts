import { expect, test } from '@playwright/test';

test('API mode saves service pricing as a draft and requires a separate approval', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  const serviceId = '64b000000000000000000001';
  await page.route('**/api/v1/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: { name: 'SYNTHETIC-Admin', kind: 'admin', permissions: ['services.manage'] },
      }),
    });
  });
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
  let pricingBody: { pricePaise: number; gstRateBps: number; taxTreatmentCode: string } | undefined;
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
      pricingBody = body;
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
  const pricingLoad = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/services/${serviceId}/pricing`) &&
      response.request().method() === 'GET',
  );
  await page.getByRole('button', { name: 'Pricing approval' }).click();
  await expect((await pricingLoad).status()).toBe(200);
  await expect(page.getByText('Not approved for public use · revision 0')).toBeVisible();
  await page.getByLabel('Customer amount (₹)').fill('1250.50');
  await page.getByLabel('Owner-approved rate (basis points)').fill('0');
  await page.getByLabel('Opaque tax treatment code').fill('SYNTHETIC_UNSET');
  await expect(page.getByLabel('Customer amount (₹)')).toHaveValue('1250.50');
  const pricingSave = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/services/${serviceId}/pricing`) &&
      response.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save unapproved pricing revision' }).click();
  await expect((await pricingSave).status()).toBe(200);
  expect(pricingBody).toMatchObject({
    pricePaise: 125050,
    gstRateBps: 0,
    taxTreatmentCode: 'SYNTHETIC_UNSET',
  });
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

test('API mode partner order book cancels only drafts and keeps recoverable errors visible', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  const orderId = '64b000000000000000000005';
  await page.route('**/api/v1/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          name: 'SYNTHETIC-Partner',
          permissions: ['orders.read', 'orders.create'],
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
  let orderStatus = 'draft';
  let failFirstCancel = true;
  let submittedReason = '';
  await page.route('**/api/v1/partner/orders**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() === 'POST' && pathname.endsWith(`/drafts/${orderId}/cancel`)) {
      const body = route.request().postDataJSON() as { reason: string };
      submittedReason = body.reason;
      if (failFirstCancel) {
        failFirstCancel = false;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Temporary cancellation failure.' }),
        });
        return;
      }
      orderStatus = 'cancelled';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: orderId, status: orderStatus, totalPaise: null }),
      });
      return;
    }
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: orderId,
              service: { name: 'SYNTHETIC-Service', key: 'synthetic_service' },
              customer: { name: 'SYNTHETIC Customer' },
              status: orderStatus,
              totalPaise: null,
              createdAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 100,
        }),
      });
      return;
    }
    await route.fallback();
  });

  await page.goto('/partner/orders');
  await page.getByRole('button', { name: 'Cancel draft' }).click();
  await page.getByLabel('Reason for cancellation').fill('Customer withdrew request');
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText(
    'Temporary cancellation failure.',
  );
  await expect(page.getByLabel('Reason for cancellation')).toHaveValue('Customer withdrew request');

  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Draft cancellation recorded.' }),
  ).toBeVisible();
  await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel draft' })).toHaveCount(0);
  expect(submittedReason).toBe('Customer withdrew request');
});

test('API mode partner order detail reads the scoped snapshot and retries failures', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  const orderId = '64b000000000000000000006';
  await page.route('**/api/v1/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          name: 'SYNTHETIC-Partner',
          permissions: ['orders.read'],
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
  let detailAttempts = 0;
  const detailPath = `**/api/v1/partner/orders/${orderId}`;
  await page.route(detailPath, async (route) => {
    detailAttempts += 1;
    if (detailAttempts === 1) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Temporary order detail failure.' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        order: {
          id: orderId,
          status: 'cancelled',
          serviceSnapshot: {
            key: 'synthetic_service',
            name: 'SYNTHETIC-Service',
            category: 'SYNTHETIC',
          },
          customer: { name: 'SYNTHETIC Customer', email: 'customer@example.test' },
          formSnapshot: {
            version: 2,
            fields: [{ key: 'customer_name', label: 'Customer name', type: 'text' }],
            answers: { customer_name: 'SYNTHETIC Customer' },
          },
          totalPaise: null,
          createdAt: '2026-12-01T10:00:00.000Z',
        },
        events: [
          { event: 'draft_created', createdAt: '2026-12-01T10:00:00.000Z' },
          {
            event: 'draft_cancelled',
            reason: 'Customer withdrew request',
            createdAt: '2026-12-01T10:05:00.000Z',
          },
        ],
      }),
    });
  });

  await page.goto(`/partner/orders/${orderId}`);
  await expect(page.locator('main [role="alert"]')).toContainText(
    'Temporary order detail failure.',
  );
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('SYNTHETIC-Service', { exact: true })).toBeVisible();
  await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
  await expect(page.getByText('Customer withdrew request', { exact: true })).toBeVisible();
  await expect(page.getByText('Customer name', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Pricing and charges are not available for this draft.', { exact: true }),
  ).toBeVisible();
  expect(detailAttempts).toBe(2);
  expect(await page.locator('main').count()).toBe(1);
  await expect(page.getByRole('link', { name: 'Back to orders' })).toBeVisible();
  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
});
