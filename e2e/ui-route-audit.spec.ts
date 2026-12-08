import { expect, test } from '@playwright/test';

const routes = [
  '/',
  '/services',
  '/plans',
  '/apply',
  '/apply/status?token=demo-token',
  '/apply/verify?token=demo-token',
  '/forgot-password',
  '/income-calculator',
  '/order-status?token=demo-order-650000000000000000000001',
  '/p/demo-lead-page',
  '/privacy',
  '/refunds',
  '/reset-password?token=demo-token',
  // Legacy /status/[token] links are intentionally retired and covered by
  // the dedicated status-link privacy test.
  '/terms',
  '/login',
  '/admin/login',
  '/admin/forgot-password',
  '/admin/2fa/setup',
  '/admin/2fa/verify',
  '/2fa/verify',
  '/change-password?forced=1',
  '/admin',
  '/admin/applications',
  '/admin/audit',
  '/admin/commissions',
  '/admin/content',
  '/admin/forms',
  '/admin/ledger',
  '/admin/orders',
  '/admin/partners',
  '/admin/payouts',
  '/admin/plans',
  '/admin/reports',
  '/admin/roles',
  '/admin/services',
  '/admin/settings',
  '/admin/tickets',
  '/admin/users',
  '/admin/wallet-requests',
  '/admin/wallet/topups',
  '/partner',
  '/partner/commissions',
  '/partner/customers',
  '/partner/leads',
  '/partner/learn',
  '/partner/network',
  '/partner/notices',
  '/partner/orders',
  '/partner/orders/new',
  '/partner/orders/650000000000000000000001',
  '/partner/payouts',
  '/partner/profile',
  '/partner/services',
  '/partner/support',
  '/partner/team',
  '/partner/tickets',
  '/partner/tools/invoice',
  '/partner/tools/lead-pages',
  '/partner/wallet',
];

test('all implemented routes render with usable landmarks at supported viewport widths', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  for (const width of [375, 768, 1280, 1728]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('franchise-crm-api-mode', 'mock');
      localStorage.setItem('franchise-crm-mock-error-rate', '0');
      localStorage.setItem(
        'franchise-crm-demo-user',
        location.pathname.startsWith('/admin')
          ? '64a100000000000000000001'
          : '64a100000000000000000002',
      );
    });
    page.on('pageerror', (error) => errors.push(`${width}px page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`${width}px console error: ${message.text()}`);
    });
    for (const path of routes) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${path} response`).toBe(200);
      await expect(page.locator('main').first(), `${width}px ${path} main landmark`).toBeVisible();
      await expect(page.locator('h1').first(), `${width}px ${path} page title`).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `${width}px ${path} horizontal overflow`,
      ).toBe(true);
      const unnamedControls = await page.locator('button, a').evaluateAll((elements) =>
        elements
          .filter((element) => element.getAttribute('aria-hidden') !== 'true')
          .map((element) => element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '')
          .filter((name) => !name),
      );
      expect(unnamedControls, `${width}px ${path} accessible names`).toEqual([]);
    }
    await page.close();
  }
  expect(errors).toEqual([]);
});

test('seeded public lead page has an accessible, consent-gated enquiry flow', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/p/demo-lead-page');
  await expect(
    page.getByRole('heading', { name: 'A trusted local service partner' }),
  ).toBeVisible();
  await page.getByLabel('Your name').fill('Sana Patel');
  await page.getByLabel('Business name').fill('Patel Home Studio');
  await page.getByLabel('Mobile').fill('+919876543210');
  await page.getByLabel('I agree to be contacted about this enquiry.').check();
  await page.getByRole('button', { name: 'Send enquiry' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Thanks. Your enquiry has been sent to the local demo partner.',
  );
});

test('unavailable public lead pages explain the issue and allow retry', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/p/unpublished-demo-link');
  await expect(page.getByRole('heading', { name: 'Enquiry page unavailable' })).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toContainText('unavailable');
  const retry = page.getByRole('button', { name: 'Try loading this page again' });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByRole('heading', { name: 'Enquiry page unavailable' })).toBeVisible();
});

test('wallet screens clarify available funds, review status, and keep one nav menu open', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  });
  await page.goto('/partner/wallet');
  await expect(page.getByRole('heading', { name: 'Available to spend' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Held for orders' })).toBeVisible();
  const partnerNav = page.getByRole('navigation', { name: 'Partner navigation' });
  await partnerNav.getByText('Workspace', { exact: true }).click();
  await partnerNav.getByText('Finance', { exact: true }).click();
  await expect(partnerNav.locator('[aria-expanded="true"]')).toHaveCount(1);
  await partnerNav.getByRole('button', { name: 'Finance' }).press('Escape');
  await expect(partnerNav.locator('[aria-expanded="true"]')).toHaveCount(0);

  await page.evaluate(() =>
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001'),
  );
  await page.goto('/admin/wallet-requests');
  await expect(page.getByRole('heading', { name: 'Top-up review queue' })).toBeVisible();
  await expect(page.getByText('Pending on this page', { exact: true })).toBeVisible();
});
