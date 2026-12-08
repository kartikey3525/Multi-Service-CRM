import { expect, test } from '@playwright/test';

test('legacy token paths are retired with a generic not-found response', async ({ page }) => {
  const legacyToken = 'legacy-token-that-must-not-be-reflected';
  const response = await page.goto(`/status/${legacyToken}`);

  expect(response?.status()).toBe(404);
  await expect(page.locator('body')).not.toContainText(legacyToken);
  await expect(page.locator('body')).not.toContainText('order status');
});

test('partner creates a private status link and public view shows only order progress', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  const orderId = '64b000000000000000000021';
  const token = 'x'.repeat(43);
  let failIssue = true;
  let revokeAttempts = 0;
  await page.route('**/api/v1/auth/me', async (route) =>
    route.fulfill({
      json: {
        user: {
          name: 'SYNTHETIC-Partner',
          permissions: ['orders.read', 'orders.create'],
          partner: { id: '64b000000000000000000022', tier: 'retailer', status: 'active' },
        },
      },
    }),
  );
  await page.route(`**/api/v1/partner/orders/${orderId}`, async (route) =>
    route.fulfill({
      json: {
        order: {
          id: orderId,
          status: 'draft',
          serviceSnapshot: {
            key: 'synthetic_service',
            name: 'SYNTHETIC-Service',
            category: 'SYNTHETIC-Category',
          },
          customer: { name: 'SYNTHETIC-Customer', email: 'private@example.test' },
          formSnapshot: { version: 1, fields: [], answers: {} },
          totalPaise: null,
          createdAt: '2026-12-02T10:00:00.000Z',
        },
        events: [
          {
            event: 'draft_created',
            createdAt: '2026-12-02T10:00:00.000Z',
          },
        ],
      },
    }),
  );
  await page.route(`**/api/v1/partner/orders/${orderId}/status-link`, async (route) => {
    if (failIssue) {
      failIssue = false;
      return route.fulfill({ status: 503, json: { message: 'Temporary link failure.' } });
    }
    return route.fulfill({
      status: 201,
      json: { token, expiresAt: '2027-01-01T10:00:00.000Z' },
    });
  });
  await page.route(`**/api/v1/partner/orders/${orderId}/status-link/revoke`, async (route) => {
    expect(route.request().method()).toBe('POST');
    revokeAttempts++;
    if (revokeAttempts === 1) {
      return route.fulfill({ status: 503, json: { message: 'Temporary revoke failure.' } });
    }
    return route.fulfill({ json: { status: 'revoked' } });
  });

  await page.goto(`/partner/orders/${orderId}`);
  await expect(page.getByRole('heading', { name: 'SYNTHETIC-Customer' })).toBeVisible();
  await page.getByRole('button', { name: 'Create status link' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText('Temporary link failure.');
  await page.getByRole('button', { name: 'Create status link' }).click();
  await expect(page.getByRole('status')).toContainText('Private status link created.');
  const link = page.getByRole('link', { name: 'Open customer status page' });
  const href = await link.getAttribute('href');
  expect(href).toContain(`/status#${token}`);
  expect(new URL(href!, page.url()).pathname).toBe('/status');
  expect(new URL(href!, page.url()).search).toBe('');

  const publicPage = await context.newPage();
  await publicPage.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  let statusRequestUrl = '';
  let statusRequestMethod = '';
  let statusRequestToken = '';
  await publicPage.route('**/api/v1/public/orders/status', async (route) => {
    statusRequestUrl = route.request().url();
    statusRequestMethod = route.request().method();
    statusRequestToken = route.request().postDataJSON()?.token ?? '';
    await route.fulfill({
      json: {
        orderNumber: '00000021',
        status: 'draft',
        serviceName: 'SYNTHETIC-Service',
        updatedAt: '2026-12-02T10:00:00.000Z',
        events: [{ status: 'draft', date: '2026-12-02T10:00:00.000Z', note: 'Request saved' }],
      },
    });
  });
  await publicPage.goto(new URL(href!, page.url()).toString());
  await expect(publicPage.locator('meta[name="referrer"]')).toHaveAttribute(
    'content',
    'no-referrer',
  );
  await expect(publicPage.getByRole('heading', { name: 'SYNTHETIC-Service' })).toBeVisible();
  await expect(publicPage.getByText('Request saved')).toBeVisible();
  await expect(publicPage.getByText('private@example.test')).toHaveCount(0);
  await expect
    .poll(() => publicPage.evaluate(() => location.href))
    .toBe(new URL('/status', page.url()).toString());
  expect(statusRequestMethod).toBe('POST');
  expect(statusRequestToken).toBe(token);
  expect(statusRequestUrl).not.toContain(token);
  await expect(publicPage.getByLabel('Tracking link token')).toHaveValue('');

  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { name: 'SYNTHETIC-Customer' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await publicPage.setViewportSize({ width, height: 900 });
    expect(
      await publicPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
  }
  await page.getByRole('button', { name: 'Revoke status link' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText('Temporary revoke failure.');
  await expect(link).toBeVisible();
  await page.getByRole('button', { name: 'Revoke status link' }).click();
  await expect(page.getByRole('status')).toContainText('Private status link revoked.');
  await expect(link).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Revoke status link' })).toBeEnabled();
});
