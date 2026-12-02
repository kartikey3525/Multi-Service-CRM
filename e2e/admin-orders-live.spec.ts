import { expect, test } from '@playwright/test';

const admin = {
  user: { id: '64b100000000000000000001', permissions: ['orders.read'] },
  session: { expiresAt: '2026-12-31T00:00:00.000Z' },
};

function order(id: string, name: string) {
  return {
    _id: id,
    orderNumber: id,
    partnerId: '64b200000000000000000001',
    partner: { code: 'SYN-2001', businessName: 'SYNTHETIC-Partner Network' },
    customerName: name,
    serviceId: '64b300000000000000000001',
    serviceName: 'SYNTHETIC-Service',
    status: 'draft',
    totalPaise: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
}

async function useLiveApi(page: import('@playwright/test').Page) {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
}

test('admin order queue reads pages and opens a safe persisted draft detail', async ({ page }) => {
  await useLiveApi(page);
  const queries: URL[] = [];
  const mutations: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/admin/orders') && request.method() !== 'GET')
      mutations.push(`${request.method()} ${request.url()}`);
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: admin });
    if (url.pathname === '/api/v1/admin/orders' && route.request().method() === 'GET') {
      queries.push(url);
      const pageNumber = Number(url.searchParams.get('page'));
      return route.fulfill({
        json: {
          items: [
            order(
              pageNumber === 1 ? '64b400000000000000000001' : '64b400000000000000000002',
              `SYNTHETIC-Customer ${pageNumber}`,
            ),
          ],
          total: 26,
          page: pageNumber,
          pageSize: 25,
        },
      });
    }
    if (url.pathname === '/api/v1/admin/orders/64b400000000000000000002') {
      return route.fulfill({
        json: {
          order: {
            id: '64b400000000000000000002',
            status: 'draft',
            serviceSnapshot: {
              key: 'synthetic_service',
              name: 'SYNTHETIC-Service',
              category: 'Demo',
            },
            customer: { name: 'SYNTHETIC-Customer 2' },
            formSnapshot: {
              version: 1,
              fields: [{ key: 'customer_name', label: 'Customer name' }],
              answers: { customer_name: 'SYNTHETIC-Customer 2' },
            },
            totalPaise: null,
            createdAt: '2026-12-01T10:00:00.000Z',
          },
          events: [{ event: 'draft_created', createdAt: '2026-12-01T10:00:00.000Z' }],
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: `Unexpected route ${url.pathname}` } });
  });

  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { name: 'Order operations', level: 1 })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'SYNTHETIC-Customer 1' })).toBeVisible();
  await expect(
    page.getByRole('row').filter({ hasText: 'SYNTHETIC-Partner Network' }),
  ).toContainText('SYN-2001');
  const pages = page.getByRole('navigation', { name: 'Order queue pages' });
  await expect(pages.getByText('Page 1 of 2')).toBeVisible();
  await pages.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'SYNTHETIC-Customer 2' })).toBeVisible();
  await expect(pages.getByText('Page 2 of 2')).toBeVisible();
  await page
    .getByRole('button', { name: 'View details for order 64b400000000000000000002' })
    .click();
  await expect(page.getByRole('heading', { name: 'SYNTHETIC-Customer 2' })).toBeVisible();
  await expect(page.getByText('draft created')).toBeVisible();
  expect(
    queries.map((url) => [url.searchParams.get('page'), url.searchParams.get('pageSize')]),
  ).toEqual([
    ['1', '25'],
    ['2', '25'],
  ]);
  expect(mutations).toEqual([]);

  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { name: 'Order operations', level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
});

test('admin order queue shows empty and retryable error states', async ({ page }) => {
  await useLiveApi(page);
  let attempts = 0;
  let fail = true;
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: admin });
    if (url.pathname === '/api/v1/admin/orders') {
      attempts += 1;
      if (fail)
        return route.fulfill({ status: 503, json: { message: 'Order queue unavailable.' } });
      return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    }
    return route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });
  await page.goto('/admin/orders');
  await expect(page.locator('main [role="alert"]')).toContainText('Order queue unavailable.');
  fail = false;
  await page.getByRole('button', { name: 'Retry loading orders' }).click();
  await expect(page.getByText('No orders in the queue')).toBeVisible();
  expect(attempts).toBe(2);
});
