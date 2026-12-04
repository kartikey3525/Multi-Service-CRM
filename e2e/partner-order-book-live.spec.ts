import { expect, test } from '@playwright/test';

test('partner can page through live orders and filter across all pages', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ json: { user: { name: 'Synthetic Partner', permissions: ['orders.read'] } } }),
  );
  const queries: string[] = [];
  await page.route('**/api/v1/partner/orders?*', (route) => {
    expect(route.request().method()).toBe('GET');
    const query = new URL(route.request().url()).searchParams;
    const pageNumber = Number(query.get('page'));
    const status = query.get('status');
    queries.push(`${pageNumber}:${status ?? 'all'}`);
    return route.fulfill({
      json: {
        items:
          status === 'draft'
            ? []
            : [
                {
                  id: '64b400000000000000000001',
                  service: { name: 'Synthetic Service' },
                  customer: {
                    name:
                      status === 'cancelled' ? 'Cancelled Customer' : `Customer Page ${pageNumber}`,
                  },
                  status: status ?? 'draft',
                  totalPaise: null,
                  createdAt: '2026-12-03T10:00:00.000Z',
                },
              ],
        total: status === 'draft' ? 0 : status === 'cancelled' ? 1 : 26,
        page: pageNumber,
        pageSize: 25,
      },
    });
  });
  await page.goto('/partner/orders');
  await expect(page.getByText('Customer Page 1', { exact: true })).toBeVisible();
  const pages = page.getByRole('navigation', { name: 'Order book pages' });
  await pages.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Customer Page 2', { exact: true })).toBeVisible();
  const filter = page.getByRole('combobox', { name: 'Order status' });
  await filter.selectOption('cancelled');
  await expect(page.getByText('Cancelled Customer', { exact: true })).toBeVisible();
  await expect(page.getByText('Customer Page 2', { exact: true })).toHaveCount(0);
  await filter.selectOption('submitted');
  await expect(page.getByText('Customer Page 1', { exact: true })).toBeVisible();
  await expect(page.getByText('submitted', { exact: true })).toBeVisible();
  await filter.selectOption('draft');
  await expect(page.getByText('No orders match this status.')).toBeVisible();
  await filter.selectOption('');
  await expect(page.getByText('Customer Page 1', { exact: true })).toBeVisible();
  expect(queries).toEqual(['1:all', '2:all', '1:cancelled', '1:submitted', '1:draft', '1:all']);
  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(filter).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});
