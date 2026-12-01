import { expect, test } from '@playwright/test';

async function signInAsPartner(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    // Keep demo mode for the sign-in navigation, but do not overwrite an
    // explicit live-API selection on later navigations in the same context.
    if (!localStorage.getItem('franchise-crm-demo-user')) {
      localStorage.setItem('franchise-crm-api-mode', 'mock');
      localStorage.setItem('franchise-crm-mock-error-rate', '0');
    }
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
}

test('public plans distinguish the configured quota snapshot from issued plan IDs', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/plans');
  await expect(page.getByText(/Configured quota snapshot:/).first()).toBeVisible();
  await expect(
    page.getByText(/Allocation policy is pending; no IDs are issued\./).first(),
  ).toBeVisible();
});

test('partner profile displays a default-closed plan ID status across supported widths', async ({
  browser,
}) => {
  for (const width of [375, 768, 1280, 1728]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await signInAsPartner(page);
    await page.goto('/partner/profile');
    await expect(page.getByRole('heading', { name: 'Plan ID status' })).toBeVisible();
    await expect(page.getByText('ID allocation not available yet')).toBeVisible();
    await expect(
      page.getByText(/No IDs have been issued because allocation rules are not configured/),
    ).toBeVisible();
    await expect(page.locator('main')).not.toContainText('650000000000000000000001');
    const overflow = await page.evaluate(() => document.body.scrollWidth > innerWidth);
    expect(overflow, `${width}px plan ID status should not overflow`).toBe(false);
    await page.close();
  }
});

test('partner plan status recovers from a failed request and shows a useful empty state', async ({
  page,
}) => {
  let calls = 0;
  await signInAsPartner(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({
        json: { user: { id: 'demo-partner', permissions: ['invoices.read'] } },
      });
      return;
    }
    if (url.pathname === '/api/v1/partner/profile') {
      await route.fulfill({
        json: {
          profile: {
            partnerId: 'demo-partner',
            businessName: 'Demo Services',
            ownerName: 'Riya',
            email: 'partner@example.test',
            mobile: '9876543210',
            city: 'Pune',
            state: 'Maharashtra',
            pin: '411001',
            gstin: '',
            code: 'SN-DEMO',
            tier: 'master_distributor',
            status: 'active',
            twoFactorEnabled: true,
            bank: null,
          },
        },
      });
      return;
    }
    if (url.pathname === '/api/v1/files/kyc/mine') {
      await route.fulfill({ json: [] });
      return;
    }
    if (url.pathname === '/api/v1/billing/plan-id-entitlements') {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({ status: 503, json: { message: 'Service temporarily unavailable.' } });
        return;
      }
      await route.fulfill({ status: 200, json: { items: [] } });
      return;
    }
    await route.fulfill({ status: 404, json: { message: 'Unexpected route.' } });
  });
  await page.evaluate(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
  await page.goto('/partner/profile');
  await expect(page.locator('main [role="alert"]')).toContainText('Could not load plan ID status.');
  await page.getByRole('button', { name: 'Retry status' }).click();
  await expect(page.getByText('No plan purchases yet')).toBeVisible();
  await expect(page.getByText(/An approved plan invoice will appear here/)).toBeVisible();
});
