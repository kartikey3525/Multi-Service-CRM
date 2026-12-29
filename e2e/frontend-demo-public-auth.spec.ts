import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const routeScreens = [
  { path: '/', image: 'public-home' },
  { path: '/services', image: 'public-services' },
  { path: '/income-calculator', image: 'public-income-calculator' },
  { path: '/plans', image: 'public-plans' },
  { path: '/apply', image: 'public-application' },
  { path: '/apply/verify?token=demo-token' },
  { path: '/apply/status?token=64a200000000000000000001' },
  { path: '/order-status?token=demo-order-650000000000000000000001' },
  { path: '/status#demo-order-650000000000000000000001', image: 'public-order-status' },
  { path: '/terms', image: 'public-terms' },
  { path: '/privacy', image: 'public-privacy' },
  { path: '/refunds', image: 'public-refunds' },
  { path: '/change-password?forced=1' },
  { path: '/login', image: 'partner-login' },
  { path: '/forgot-password' },
  { path: '/reset-password?token=demo-token' },
  { path: '/2fa/verify' },
  { path: '/admin/login', image: 'admin-login' },
  { path: '/admin/forgot-password' },
  { path: '/admin/2fa/setup' },
  { path: '/admin/2fa/verify' },
  { path: '/admin', image: 'admin-home' },
  { path: '/admin/applications', image: 'admin-applications' },
  { path: '/admin/partners', image: 'admin-partners' },
  { path: '/admin/plans', image: 'admin-plans' },
  { path: '/admin/orders', image: 'admin-orders' },
  { path: '/admin/services', image: 'admin-services' },
  { path: '/admin/forms', image: 'admin-forms' },
  { path: '/admin/commissions', image: 'admin-commissions' },
  { path: '/admin/wallet/topups', image: 'admin-topups' },
  { path: '/admin/wallet-requests' },
  { path: '/admin/ledger', image: 'admin-ledger' },
  { path: '/admin/payouts', image: 'admin-payouts' },
  { path: '/admin/tickets', image: 'admin-tickets' },
  { path: '/admin/reports', image: 'admin-reports' },
  { path: '/admin/content', image: 'admin-content' },
  { path: '/admin/users', image: 'admin-users' },
  { path: '/admin/roles', image: 'admin-roles' },
  { path: '/admin/audit', image: 'admin-audit' },
  { path: '/admin/settings', image: 'admin-settings' },
  { path: '/partner', image: 'partner-home' },
  { path: '/partner/services', image: 'partner-services' },
  { path: '/partner/orders/new' },
  { path: '/partner/orders', image: 'partner-orders' },
  { path: '/partner/wallet', image: 'partner-wallet' },
  { path: '/partner/commissions', image: 'partner-commissions' },
  { path: '/partner/payouts', image: 'partner-payouts' },
  { path: '/partner/customers', image: 'partner-customers' },
  { path: '/partner/leads', image: 'partner-leads' },
  { path: '/partner/support', image: 'partner-support' },
  { path: '/partner/tickets', image: 'partner-tickets' },
  { path: '/partner/notices', image: 'partner-notices' },
  { path: '/partner/learn', image: 'partner-learning' },
  { path: '/partner/tools/invoice', image: 'partner-invoice' },
  { path: '/partner/tools/lead-pages', image: 'partner-lead-pages' },
  { path: '/partner/team', image: 'partner-team' },
  { path: '/partner/profile', image: 'partner-profile' },
  { path: '/partner/network', image: 'partner-network' },
];

test('public and authentication screens fit desktop, tablet, and mobile viewports', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  mkdirSync(join(process.cwd(), 'docs/screenshots'), { recursive: true });
  const errors: string[] = [];
  for (const width of [375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('franchise-crm-api-mode', 'mock');
      localStorage.setItem('franchise-crm-mock-error-rate', '0');
      if (location.pathname.startsWith('/admin'))
        localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
      if (location.pathname.startsWith('/partner'))
        localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
    });
    page.on('pageerror', (error) => errors.push(`${width}px page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`${width}px console error: ${message.text()}`);
    });
    for (const screen of routeScreens) {
      const response = await page.goto(screen.path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${screen.path} response`).toBe(200);
      await expect(page.locator('h1').first(), `${width}px ${screen.path} heading`).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      const hasHorizontalOverflow = await page.evaluate(
        () => document.body.scrollWidth > window.innerWidth,
      );
      expect(hasHorizontalOverflow, `${width}px ${screen.path} horizontal overflow`).toBe(false);
      const unlabeledButtons = await page
        .locator('button')
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
            .filter((label) => !label),
        );
      expect(unlabeledButtons, `${width}px ${screen.path} accessible button names`).toEqual([]);
      if (width === 1280 && screen.image) {
        await page.waitForTimeout(550);
        await page.screenshot({
          path: join('docs/screenshots', `${screen.image}-1280.png`),
          fullPage: true,
        });
      }
    }
    await page.close();
  }
  expect(errors).toEqual([]);
});

test('partner and admin portal navigation stays grouped and compact', async ({ page }) => {
  test.setTimeout(60_000);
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
  await page.goto('/partner');
  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 900 });
    const partnerNav = page.getByRole('navigation', { name: 'Partner navigation' });
    await expect(partnerNav).toBeVisible();
    await expect(partnerNav.locator('.portal-nav-group')).toHaveCount(4);
    await expect(partnerNav.getByRole('button', { name: 'Workspace' })).toBeVisible();
    await expect(partnerNav.getByRole('button', { name: 'Finance' })).toBeVisible();
    await expect(partnerNav.getByRole('button', { name: 'Growth' })).toBeVisible();
    await expect(partnerNav.getByRole('button', { name: 'Support' })).toBeVisible();
    const workspaceGroup = partnerNav.locator('.portal-nav-group').filter({ hasText: 'Workspace' });
    const growthGroup = partnerNav.locator('.portal-nav-group').filter({ hasText: 'Growth' });
    await workspaceGroup.getByRole('button', { name: 'Workspace' }).click();
    await growthGroup.getByRole('button', { name: 'Growth' }).click();
    await expect(partnerNav.locator('.portal-nav-group.is-open')).toHaveCount(1);
    await expect(growthGroup).toHaveClass(/is-open/);
    const financeGroup = partnerNav.locator('.portal-nav-group').filter({ hasText: 'Finance' });
    await financeGroup.getByRole('button', { name: 'Finance' }).click();
    await expect(partnerNav.locator('.portal-nav-group.is-open')).toHaveCount(1);
    await expect(financeGroup).toHaveClass(/is-open/);
    await expect(partnerNav.getByRole('link', { name: 'Wallet' })).toBeVisible();
    await expect(partnerNav.getByRole('link', { name: 'Commissions' })).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
    expect(
      await page.locator('.portal-header').evaluate((header) => {
        const actions = header.querySelector('.header-actions')?.getBoundingClientRect();
        const summaries = [...header.querySelectorAll('.portal-nav-group > button')].map((node) =>
          node.getBoundingClientRect(),
        );
        return Boolean(
          actions &&
          summaries.some(
            (summary) =>
              summary.right > actions.left &&
              summary.left < actions.right &&
              summary.bottom > actions.top &&
              summary.top < actions.bottom,
          ),
        );
      }),
      `partner navigation overlaps header actions at ${width}px`,
    ).toBe(false);
    if (width === 1280)
      expect(
        await page
          .locator('.portal-header')
          .evaluate((header) => header.getBoundingClientRect().height),
      ).toBeLessThan(220);
  }

  await page.goto('/admin');
  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 900 });
    const adminNav = page.getByRole('navigation', { name: 'Admin navigation' });
    await expect(adminNav).toBeVisible();
    await expect(adminNav.locator('.portal-nav-group')).toHaveCount(5);
    await expect(adminNav.getByRole('button', { name: 'Catalog' })).toBeVisible();
    await expect(adminNav.getByRole('button', { name: 'Operations' })).toBeVisible();
    const workspaceGroup = adminNav.locator('.portal-nav-group').filter({ hasText: 'Workspace' });
    const catalogGroup = adminNav.locator('.portal-nav-group').filter({ hasText: 'Catalog' });
    await workspaceGroup.getByRole('button', { name: 'Workspace' }).click();
    await catalogGroup.getByRole('button', { name: 'Catalog' }).click();
    await expect(adminNav.locator('.portal-nav-group.is-open')).toHaveCount(1);
    await expect(catalogGroup).toHaveClass(/is-open/);
    const accessGroup = adminNav.locator('.portal-nav-group').filter({ hasText: 'Access' });
    await accessGroup.getByRole('button', { name: 'Access' }).click();
    await expect(adminNav.locator('.portal-nav-group.is-open')).toHaveCount(1);
    await expect(accessGroup).toHaveClass(/is-open/);
    await expect(adminNav.getByRole('link', { name: 'Users' })).toBeVisible();
    await expect(adminNav.getByRole('link', { name: 'Audit log' })).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
    expect(
      await page.locator('.portal-header').evaluate((header) => {
        const actions = header.querySelector('.header-actions')?.getBoundingClientRect();
        const summaries = [...header.querySelectorAll('.portal-nav-group > button')].map((node) =>
          node.getBoundingClientRect(),
        );
        return Boolean(
          actions &&
          summaries.some(
            (summary) =>
              summary.right > actions.left &&
              summary.left < actions.right &&
              summary.bottom > actions.top &&
              summary.top < actions.bottom,
          ),
        );
      }),
      `admin navigation overlaps header actions at ${width}px`,
    ).toBe(false);
  }
});

test('A4 application and partner administration screens fit the supported viewports', async ({
  browser,
}) => {
  const errors: string[] = [];
  for (const width of [375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('franchise-crm-api-mode', 'mock');
      localStorage.setItem('franchise-crm-mock-error-rate', '0');
      localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
    });
    page.on('pageerror', (error) => errors.push(`${width}px page error: ${error.message}`));
    for (const path of ['/apply', '/admin/applications', '/admin/partners']) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${path} response`).toBe(200);
      await expect(page.locator('h1').first(), `${width}px ${path} heading`).toBeVisible();
      const hasHorizontalOverflow = await page.evaluate(
        () => document.body.scrollWidth > window.innerWidth,
      );
      expect(hasHorizontalOverflow, `${width}px ${path} horizontal overflow`).toBe(false);
      const unlabeledButtons = await page
        .locator('button')
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
            .filter((label) => !label),
        );
      expect(unlabeledButtons, `${width}px ${path} accessible button names`).toEqual([]);
    }
    await page.close();
  }
  expect(errors).toEqual([]);
});

test('partner can create an order from the dedicated route and find it in the order list', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await page.goto('/partner/orders/new');
  await expect(page.getByRole('heading', { name: /new order/i })).toBeVisible();
  const orderCard = page.locator('article').filter({
    has: page.getByRole('heading', { name: 'Utility bill payments' }),
  });
  await orderCard.getByLabel('Customer name').fill('A2 New Order Customer');
  await orderCard.getByLabel('Customer mobile').fill('9876543210');
  await orderCard.getByRole('checkbox').check();
  await orderCard.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Order SN-26-/ })).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await page.getByRole('link', { name: /view your orders/i }).click();
  await expect(page).toHaveURL(/\/partner\/orders$/);
  await expect(page.getByText('A2 New Order Customer')).toBeVisible();
});

test('partner opens an order detail and admin inspects an order from the operations queue', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await page.goto('/partner/orders');
  await page
    .getByRole('link', { name: /view order SN-26-/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/partner\/orders\/[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { name: /order details/i })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Order timeline' })).toBeVisible();

  await page.goto('/admin/login');
  await page.getByRole('button', { name: /Super administrator/ }).click();
  await page.getByLabel('Authenticator code').fill('123456');
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.goto('/admin/orders');
  await page
    .getByRole('button', { name: /View details for order SN-26-/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: /order details/i })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Order timeline' })).toBeVisible();
});

test('partner can answer an open operations query from the order detail', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await page.goto('/partner/orders/650000000000000000000004');
  await expect(page.getByRole('heading', { name: /order details/i })).toBeVisible();
  await page.getByLabel('Your response').fill('The updated document is attached for review.');
  await page.getByRole('button', { name: 'Send response' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Your response was added to the order timeline.' }),
  ).toBeVisible();
  await expect(
    page.getByText('Partner response: The updated document is attached for review.'),
  ).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
});

test('partner places an order, requests funds, records customers and support, and manages their team', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await expect(page.getByText('Available wallet')).toBeVisible();

  await page.goto('/partner/services');
  const orderCard = page.locator('article').filter({
    has: page.getByRole('heading', { name: 'Utility bill payments' }),
  });
  await orderCard.getByLabel('Customer name').fill('Asha Kulkarni');
  await orderCard.getByLabel('Customer mobile').fill('9876543211');
  await orderCard.getByRole('checkbox').check();
  await orderCard.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('status')).toContainText('Order SN-26-');
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);

  await page.goto('/partner/wallet');
  await page.getByLabel('Amount (₹)').fill('1200.50');
  await page.getByLabel('Payment date').fill('2026-11-26');
  await page.getByLabel('Bank reference').fill('DEMO-BANK-8831');
  await page.getByLabel(/Payment proof/).setInputFiles({
    name: 'payment-proof.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF demo payment proof'),
  });
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByRole('status')).toContainText('Top-up request sent');
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);

  await page.goto('/partner/customers');
  await page.getByLabel('Full name').fill('Sana Merchant');
  await page.getByLabel('Mobile').fill('+919876543219');
  await page.getByLabel('Customer consent recorded').check();
  await page.getByRole('button', { name: 'Add customer' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: /^Customer added to your book\.$/ }),
  ).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);

  await page.goto('/partner/tickets');
  await page.getByLabel('Subject').fill('Need help with service documents');
  await page.getByLabel('Details').fill('Please confirm the required attachment format.');
  await page.getByRole('button', { name: 'Create ticket' }).click();
  await expect(page.getByText(/Support request created: TKT-26-\d+\./)).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);

  await page.goto('/partner/team');
  await page.getByLabel('Team member name').fill('Nikhil Rao');
  await page
    .locator('form')
    .filter({ hasText: 'Team member name' })
    .getByLabel('Email')
    .fill('nikhil.staff@example.demo');
  await page.getByLabel('View orders').check();
  await page.getByRole('button', { name: 'Create staff invitation' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Staff invitation is ready.' }),
  ).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await expect(page.getByText('nikhil.staff@example.demo')).toBeVisible();
});

test('partner submits private wallet proof and admin rejects with a reason and adjusts ledger', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await page.goto('/partner/wallet');
  await page.getByLabel('Amount (₹)').fill('725.25');
  await page.getByLabel('Payment date').fill('2026-11-26');
  await page.getByLabel('Bank reference').fill('A3-PRIVATE-PROOF-001');
  await page.getByLabel(/Payment proof/).setInputFiles({
    name: 'transfer-proof.png',
    mimeType: 'image/png',
    buffer: Buffer.from('demo proof image'),
  });
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByRole('status')).toContainText('Top-up request sent');
  await expect(page.getByText('A3-PRIVATE-PROOF-001')).toBeVisible();
  await expect(
    page.locator('tr').filter({ hasText: 'A3-PRIVATE-PROOF-001' }).locator('.status-badge.private'),
  ).toBeVisible();
  await expect(
    page.locator('tr').filter({ hasText: 'A3-PRIVATE-PROOF-001' }).locator('.status-badge.pending'),
  ).toBeVisible();

  await page.evaluate(() =>
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001'),
  );
  page.on('dialog', async (dialog) => {
    if (dialog.type() === 'prompt') await dialog.accept('Duplicate reference verified by finance.');
    else await dialog.accept();
  });
  await page.goto('/admin/wallet-requests');
  await expect(page.locator('main h1', { hasText: 'Wallet approvals' })).toBeVisible();
  const requestRow = page.locator('tr').filter({ hasText: 'A3-PRIVATE-PROOF-001' });
  await expect(requestRow).toBeVisible();
  await requestRow.getByRole('button', { name: 'Decline' }).click();
  const declineDialog = page.getByRole('dialog');
  await declineDialog.locator('input').fill('Duplicate reference verified by finance.');
  await declineDialog.getByRole('button', { name: 'Confirm decline' }).click();
  await expect(page.getByText(/Top-up declined/).first()).toBeVisible();
  await expect(page.getByText('Duplicate reference verified by finance.')).toBeVisible();

  await page.goto('/admin/ledger');
  await page.getByLabel('Search ledger').fill('Wallet top-up');
  await expect(page.getByText('Wallet top-up').first()).toBeVisible();
  await page.getByLabel('Partner wallet').selectOption('64a100000000000000000003');
  await page.getByLabel('Adjustment amount (₹)').fill('10.25');
  await page.getByLabel('Reason').fill('A3 e2e reconciliation');
  await page.getByRole('button', { name: 'Record adjustment' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Wallet adjustment recorded' }),
  ).toBeVisible();
  await page.getByLabel('Search ledger').fill('A3 e2e reconciliation');
  await expect(page.getByText(/Admin adjustment: A3 e2e reconciliation/)).toBeVisible();
});

test('partner login is complete before saving a lead', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await page.goto('/partner/leads');
  await page.getByLabel('Your name').fill('Isolated Lead');
  await page.getByLabel('Business name').fill('Session Repro');
  await page.getByLabel('Mobile').fill('+919811223345');
  await page.getByLabel('I have permission to contact this prospect').check();
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: /^Lead saved to your pipeline\.$/ }),
  ).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await expect(page.getByText('Isolated Lead')).toBeVisible();
});

test('partner manages leads, learning, invoices, and public lead capture', async ({ page }) => {
  mkdirSync(join(process.cwd(), 'docs/screenshots'), { recursive: true });
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);

  await page.goto('/partner/leads');
  await page.getByLabel('Your name').fill('Leela Menon');
  await page.getByLabel('Business name').fill('Menon Craft House');
  await page.getByLabel('Mobile').fill('+919811223344');
  await page.getByLabel('I have permission to contact this prospect').check();
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: /^Lead saved to your pipeline\.$/ }),
  ).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await expect(page.getByText('Leela Menon')).toBeVisible();

  await page.goto('/partner/learn');
  await page.getByRole('button', { name: 'Mark complete' }).first().click();
  await expect(page.getByRole('status')).toContainText('Lesson marked complete');
  const moduleCards = page.locator('.growth-card');
  const quizAnswers = [
    ['Ask and record customer consent', 'Use the agreed contact method'],
    ['Use the current service checklist', 'Check readable scans and matching details'],
    ['Through ledger entries', 'Use the secure tracking link'],
  ];
  for (let index = 0; index < 3; index += 1) {
    const card = moduleCards.nth(index);
    if (index > 0) await card.getByRole('button', { name: 'Mark complete' }).click();
    for (const answer of quizAnswers[index]!) await card.getByLabel(answer).check();
    await card.getByRole('button', { name: 'Submit quiz' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Passed/ })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Issue completion certificate' }).click();
  await expect(page.getByRole('region', { name: 'Completion certificate' })).toBeVisible();
  await page.getByRole('button', { name: 'Download copy' }).first().click();

  await page.goto('/partner/tools/invoice');
  await page.getByLabel('Client name').fill('A2 Invoice Client');
  await page.getByLabel('Business name').fill('A2 Demo Client Pvt Ltd');
  await page.getByLabel('Mobile').fill('+919811223355');
  await page.getByLabel('State').fill('Maharashtra');
  await page.getByRole('button', { name: 'Save client' }).click();
  await expect(page.getByRole('status')).toContainText('saved');
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Calculate preview' }).click();
  await expect(page.getByRole('heading', { name: 'Customer invoice preview' })).toBeVisible();
  await expect(page.locator('.invoice-total')).toContainText('₹');
  await page.getByRole('button', { name: 'Save invoice' }).click();
  await expect(
    page.locator('p[role="status"]').filter({ hasText: /Invoice .* saved to history\./ }),
  ).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'SN-MH-2048/2026-27/0001' })).toBeVisible();

  await page.goto('/partner/tools/lead-pages');
  await page.getByLabel('Page name').fill('GST enquiry');
  await page.getByLabel('Headline').fill('Get help with GST registration');
  await page
    .getByLabel('Supporting text')
    .fill('Our local team can walk you through the documents and next steps.');
  await page.getByRole('button', { name: 'Create preview' }).click();
  await expect(page.getByRole('status')).toContainText('ready for preview');
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish page' }).click();
  await expect(page.getByRole('status')).toContainText('published');
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  const capturePath = await page
    .locator('article, .card')
    .filter({ hasText: 'Get help with GST registration' })
    .locator('a[href^="/p/"]')
    .getAttribute('href');
  expect(capturePath).toMatch(/^\/p\//);
  await page.goto(capturePath!);
  await expect(page.getByRole('heading', { name: 'Get help with GST registration' })).toBeVisible();
  await page.screenshot({
    path: join('docs/screenshots', 'public-lead-capture-1280.png'),
    fullPage: true,
  });
  await page.getByLabel('Your name').fill('Sonia Rao');
  await page.getByLabel('Business name').fill('Rao Textiles');
  await page.getByLabel('Mobile').fill('+919800112233');
  await page.getByLabel('I agree to be contacted about this enquiry.').check();
  await expect(page.getByLabel('Leave this field blank')).toBeEmpty();
  await page.getByRole('button', { name: 'Send enquiry' }).click();
  await expect(page.getByRole('status')).toContainText('enquiry has been sent');
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
});

test('partner can invite a lower-tier partner after the async form save', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await page.goto('/partner/team');
  const form = page.locator('form').filter({ hasText: 'Partner tier' });
  await form.getByLabel('Business name').fill('A2 Async Invite Demo');
  await form.getByLabel('Owner name').fill('Anika Rao');
  await form.getByLabel('Email').fill('anika.a2@example.demo');
  await form.getByLabel('Mobile').fill('+91 98765 10002');
  await expect(form.getByLabel('Partner tier')).toHaveValue('distributor');
  const sendInvitation = form.getByRole('button', { name: 'Send invitation' });
  await expect(sendInvitation).toBeEnabled();
  await sendInvitation.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Partner invitation created.' }),
  ).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await expect(form.getByLabel('Business name')).toBeEmpty();
});

test('A14 public routes expose an estimate, secure order tracking, legal drafts, and separate auth errors', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Your local business/ })).toBeVisible();
  await page.getByRole('link', { name: 'Income estimate' }).click();
  await expect(page).toHaveURL(/\/income-calculator$/);
  await page.getByLabel('Partner tier').selectOption('retailer');
  await page.getByLabel('Completed orders per month').fill('10');
  await page.getByLabel('Average order value (₹)').fill('10000.00');
  await page.getByRole('button', { name: 'Calculate estimate' }).click();
  await expect(page.getByRole('region', { name: 'Illustrative income estimate' })).toContainText(
    '₹2,000.00',
  );
  await expect(page.getByText(/estimate only/i)).toBeVisible();

  await page.goto('/status#demo-order-650000000000000000000001');
  await expect(page.getByRole('heading', { name: 'Track a service request' })).toBeVisible();
  await expect(page.getByText('SN-26-10501')).toBeVisible();
  await expect(page.getByRole('list')).toBeVisible();
  await page.goto('/status');
  await page.getByLabel('Tracking link token').fill('invalid-order-token');
  await page.getByRole('button', { name: 'Check status' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText(/invalid or expired/i);

  for (const [path, heading] of [
    ['/terms', 'Terms of service'],
    ['/privacy', 'Privacy notice'],
    ['/refunds', 'Refund policy'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByText(/owner-approved legal text is pending/i)).toBeVisible();
  }

  await page.goto('/login');
  await page.getByLabel('Email address').fill('not-a-demo-user@example.invalid');
  await page.getByLabel('Password').fill('invalid-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('form [role="alert"]')).toContainText('Use one of the demo accounts');

  await page.goto('/admin/login');
  await expect(page.getByText('Administrator access uses an authenticator check.')).toBeVisible();
  await page.getByLabel('Email address').fill('not-an-admin@example.invalid');
  await page.getByLabel('Password').fill('invalid-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('form [role="alert"]')).toContainText('Use one of the demo accounts');
});

test('A13 partner can edit staff access, review network performance, and manage profile settings', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: /Master distributor/ }).click();
  await expect(page).toHaveURL(/\/partner$/);

  await page.goto('/partner/team');
  await page.getByLabel('Team member name').fill('A13 Access Member');
  const inviteForm = page.locator('form').filter({ hasText: 'Team member name' });
  await inviteForm.getByLabel('Email').fill('a13-access@example.demo');
  await inviteForm.getByLabel('View orders').check();
  await inviteForm.getByRole('button', { name: 'Create staff invitation' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Staff invitation is ready.' }),
  ).toBeVisible();
  const memberRow = page.locator('tr').filter({ hasText: 'a13-access@example.demo' });
  await memberRow.getByRole('button', { name: 'Edit access' }).click();
  await memberRow.getByLabel('View customers').check();
  await memberRow.getByRole('button', { name: 'Save access' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Staff permissions updated.' }),
  ).toBeVisible();

  await page.goto('/partner/network');
  await expect(page.getByRole('heading', { name: 'Partner network' })).toBeVisible();
  await expect(page.getByText('Network orders')).toBeVisible();
  await expect(page.getByText('Gross recorded order value')).toBeVisible();

  await page.goto('/partner/profile');
  await expect(page.getByRole('heading', { name: 'Plan ID status' })).toBeVisible();
  await expect(page.getByText('ID allocation not available yet')).toBeVisible();
  await expect(
    page.getByText(/No IDs have been issued because allocation rules are not configured/),
  ).toBeVisible();
  await page.getByLabel('Business name').fill('A13 Updated Services');
  await page.getByLabel('Owner name').fill('Aarav A13');
  await page.getByLabel('Business email').fill('aarav.a13@example.demo');
  await page.getByLabel('Mobile').fill('+919876543210');
  await page.getByLabel('City').fill('Pune');
  await page.getByLabel('State').fill('Maharashtra');
  await page.getByLabel('PIN code').fill('411001');
  await page.getByLabel('GSTIN (optional)').fill('27AABCS1234F1Z5');
  await page.getByRole('button', { name: 'Save business details' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Business details saved.' }),
  ).toBeVisible();
  await page.getByLabel('Account holder').fill('Aarav A13');
  await page.getByLabel('Account number').fill('123456789012');
  await page.getByLabel('IFSC').fill('HDFC0001234');
  await page.getByRole('button', { name: 'Save bank details' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Only the last four account digits' }),
  ).toBeVisible();
  await expect(page.getByText('•••• 9012')).toBeVisible();
  await page.getByRole('button', { name: 'Enable 2FA' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: '2FA preference updated.' }),
  ).toBeVisible();
  await page.getByLabel('New password (12 characters minimum)').fill('A13-demo-password-123');
  await page.getByLabel('Confirm new password').fill('A13-demo-password-123');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Password change recorded' }),
  ).toBeVisible();
  await page.getByLabel('Document type').selectOption('identity_proof');
  await page.getByLabel('File').setInputFiles({
    name: 'a13-identity-proof.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('private demo identity proof'),
  });
  await page.getByRole('button', { name: 'Upload privately' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'KYC document uploaded securely' }),
  ).toBeVisible();
  await expect(page.getByText(/identity proof · application\/pdf/)).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
});

test('public service and application actions lead through the demo application flow', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Browse services' }).click();
  await expect(page).toHaveURL(/\/services$/);
  await page.goto('/plans');
  await page
    .getByRole('link', { name: /Apply for this path/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/apply\?tier=retailer$/);
  await expect(page.getByLabel('Partner tier requested')).toHaveValue('retailer');
  await page.getByLabel('Your full name').fill('Mira Kulkarni');
  await page.getByLabel('Email address').fill('mira@example.demo');
  await page.getByLabel('Mobile number').fill('+919876543210');
  await page.getByLabel('Business name').fill('Kulkarni Digital Desk');
  await page.getByLabel('Business legal type').fill('Sole proprietorship');
  await page.getByLabel('City').fill('Pune');
  await page.getByLabel('State').fill('Maharashtra');
  await page.getByLabel('Six-digit PIN code').fill('411001');
  await page.getByRole('button', { name: 'Check territory availability' }).click();
  await expect(page.getByRole('status')).toContainText('Applications are available');
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByRole('status')).toContainText('Application received');
  const applicationStatusUrl = await page
    .getByRole('link', { name: 'Check an application' })
    .getAttribute('href');
  await page.getByRole('link', { name: 'Verify email (demo)' }).click();
  await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
  await page.goto(applicationStatusUrl!);
  await expect(page.getByRole('heading', { name: 'Check an application' })).toBeVisible();
  await expect(page.locator('.status-badge')).toContainText('submitted');
});

test('admin can review an application and manage a partner from seeded demo data', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  });
  page.on('dialog', (dialog) =>
    dialog.type() === 'prompt' ? dialog.accept('UTR-A8-PLAYWRIGHT') : dialog.accept(),
  );

  await page.goto('/admin/applications');
  await expect(page.getByRole('row').filter({ hasText: 'Neha Desai' })).toBeVisible();
  await page.getByLabel('Search applications').fill('Neha Desai');
  const applicationRow = page.getByRole('row').filter({ hasText: 'Neha Desai' });
  await applicationRow.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByRole('heading', { name: 'Desai Tax & Digital' })).toBeVisible();
  await page.getByLabel('Parent partner').selectOption('64a100000000000000000004');
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status')).toContainText('pending_payment');

  await page.goto('/admin/partners');
  await page.getByLabel('Search partners').fill('Westline Enterprise Desk');
  const partnerRow = page.getByRole('row').filter({ hasText: 'Westline Enterprise Desk' });
  await partnerRow.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { name: /Westline Enterprise Desk/ })).toBeVisible();
  await page.getByRole('button', { name: 'Suspend partner and revoke sessions' }).click();
  await expect(page.getByRole('status')).toContainText('Partner suspended');
  await page.getByRole('button', { name: 'Reactivate partner' }).click();
  await expect(page.getByRole('status')).toContainText('Partner reactivated');
  await page.getByRole('button', { name: 'Reset partner 2FA' }).click();
  await expect(page.getByRole('status')).toContainText('reset link');
});

test('public plan catalogue reflects seeded plans and admin can edit, deactivate, and create plans', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  });
  page.on('dialog', (dialog) => dialog.accept());

  await page.goto('/plans');
  await expect(page.getByRole('heading', { name: 'Retail Partner Starter' })).toBeVisible();
  await expect(page.getByText(/Demo sample price band/).first()).toBeVisible();
  await expect(page.getByText(/Configured quota snapshot:/).first()).toBeVisible();
  await expect(
    page.getByText(/Allocation policy is pending; no IDs are issued\./).first(),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Apply for this path/ }).first()).toHaveAttribute(
    'href',
    /\/apply\?tier=retailer$/,
  );

  await page.goto('/admin/plans');
  await expect(page.locator('h1', { hasText: 'Plan management' })).toBeVisible();

  const retailRow = page.getByRole('row').filter({ hasText: 'Retail Partner Starter' });
  await retailRow.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Maximum price (₹)').fill('37500.00');
  await page.getByLabel('ID quota').fill('3');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByRole('status')).toContainText('Plan updated');

  await page.getByLabel('Plan name').fill('A5 Demo Expansion');
  await page.getByLabel('Partner tier').selectOption('distributor');
  await page.getByLabel('Minimum price (₹)').fill('45000.00');
  await page.getByLabel('Maximum price (₹)').fill('90000.00');
  await page.getByLabel('ID quota').fill('18');
  await page.getByLabel('Plan description').fill('Demo plan for the A5 review flow.');
  await page.getByRole('button', { name: 'Create plan' }).click();
  await expect(page.getByRole('status')).toContainText('Plan created');
  await expect(page.getByRole('row').filter({ hasText: 'A5 Demo Expansion' })).toBeVisible();

  const updatedRetailRow = page.getByRole('row').filter({ hasText: 'Retail Partner Starter' });
  await updatedRetailRow.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('status')).toContainText('Plan deactivated');
  await page.goto('/plans');
  await expect(page.getByRole('heading', { name: 'Retail Partner Starter' })).toHaveCount(0);
});

test('A5 plan screens fit the supported viewports', async ({ browser }) => {
  for (const width of [375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('franchise-crm-api-mode', 'mock');
      localStorage.setItem('franchise-crm-mock-error-rate', '0');
      localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
    });
    for (const path of ['/plans', '/admin/plans']) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${path} response`).toBe(200);
      await expect(page.locator('h1').first(), `${width}px ${path} heading`).toBeVisible();
      expect(
        await page.evaluate(() => document.body.scrollWidth > window.innerWidth),
        `${width}px ${path} horizontal overflow`,
      ).toBe(false);
      const unlabeledButtons = await page
        .locator('button')
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
            .filter((label) => !label),
        );
      expect(unlabeledButtons, `${width}px ${path} accessible button names`).toEqual([]);
    }
    await page.close();
  }
});

test('A6 public services reflect the catalogue and admin can configure services and versioned forms', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
    if (!sessionStorage.getItem('a6-demo-store-reset')) {
      localStorage.removeItem('franchise-crm-demo-store');
      sessionStorage.setItem('a6-demo-store-reset', '1');
    }
  });
  page.on('dialog', (dialog) => dialog.accept());

  await page.goto('/services');
  await expect(page.getByRole('heading', { name: 'Utility bill payments' })).toBeVisible();
  await expect(page.getByText('Bill payments').first()).toBeVisible();

  await page.goto('/admin/services');
  await expect(page.locator('h1', { hasText: 'Service catalogue' })).toBeVisible();
  await page.getByLabel('Service name').fill('A6 Local Permit Help');
  await page.getByLabel('Service key').fill('a6_local_permit');
  await page.getByLabel('Category').fill('Local registrations');
  await page.getByLabel('Base price (₹)').fill('250.00');
  await page.getByLabel('Internal cost (₹)').fill('125.00');
  await page.getByLabel('GST rate (bps)').fill('1800');
  await page.getByLabel('Required documents').fill('Identity proof, Application form');
  await page.getByLabel('Turnaround time (hours)').fill('72');
  await page.getByRole('button', { name: 'Add service' }).click();
  await expect(page.locator('.success-message')).toContainText('Service created');

  const serviceRow = page.getByRole('row').filter({ hasText: 'A6 Local Permit Help' });
  await expect(serviceRow).toContainText('Local registrations');
  await serviceRow.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Turnaround time (hours)').fill('48');
  await page.getByRole('button', { name: 'Save service' }).click();
  await expect(page.locator('.success-message')).toContainText('Service updated');

  await page.goto('/admin/forms');
  await expect(page.locator('h1', { hasText: 'Form builder' })).toBeVisible();
  await page.getByLabel('Service to configure').selectOption('a6_local_permit');
  await expect(page.locator('.form-version')).toContainText('A6 Local Permit Help · version 1');
  await page.getByRole('button', { name: 'Add field' }).click();
  await expect(page.locator('.a6-field-card')).toHaveCount(5);
  await page.getByLabel('Field key').last().fill('permit_number');
  await page.getByLabel('Field label').last().fill('Permit number');
  await page.getByLabel('Field type').last().selectOption('text');
  await page.locator('.a6-field-card').last().locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Save new form version' }).click();
  await expect(page.locator('.success-message')).toContainText(/version \d+/);

  await page.goto('/admin/services');
  const updatedServiceRow = page.getByRole('row').filter({ hasText: 'A6 Local Permit Help' });
  await updatedServiceRow.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.locator('.success-message')).toContainText('Service deactivated');
  await page.goto('/services');
  await expect(page.getByRole('heading', { name: 'A6 Local Permit Help' })).toHaveCount(0);
});

test('A6 service and form screens fit the supported viewports', async ({ browser }) => {
  for (const width of [375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('franchise-crm-api-mode', 'mock');
      localStorage.setItem('franchise-crm-mock-error-rate', '0');
      localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
    });
    for (const path of ['/services', '/admin/services', '/admin/forms']) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${path} response`).toBe(200);
      await expect(page.locator('h1').first(), `${width}px ${path} heading`).toBeVisible();
      expect(
        await page.evaluate(() => document.body.scrollWidth > window.innerWidth),
        `${width}px ${path} horizontal overflow`,
      ).toBe(false);
      const unlabeledButtons = await page
        .locator('button')
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
            .filter((label) => !label),
        );
      expect(unlabeledButtons, `${width}px ${path} accessible button names`).toEqual([]);
    }
    await page.close();
  }
});

test('A7 partner reviews customer service history, schedules reminders, follows up leads, and converts prospects', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  });

  await page.goto('/partner/customers');
  const customerRow = page.getByRole('row').filter({ hasText: 'Asha Kulkarni' }).first();
  await customerRow.getByRole('button', { name: 'View customer Asha Kulkarni' }).click();
  await expect(page.getByRole('heading', { name: 'Customer details' })).toBeVisible();
  await expect(page.getByText('Service history', { exact: true })).toBeVisible();
  await expect(page.locator('.customer-history tbody tr').first()).toBeVisible();
  await page.getByLabel('Reminder title').fill('Check document status');
  await page.getByLabel('Due date').fill('2027-01-10T10:00');
  await page.getByRole('button', { name: 'Schedule reminder' }).click();
  await expect(page.getByText('Reminder scheduled.', { exact: true })).toBeVisible();
  await expect(page.getByText('Check document status')).toBeVisible();

  await page.goto('/partner/leads');
  const leadRow = page.getByRole('row').filter({ hasText: 'Karan Shah' });
  await leadRow.getByText('Schedule follow-up').click();
  await leadRow.getByLabel('Follow-up note').fill('Send updated service checklist');
  await leadRow.getByLabel('Follow-up due date').fill('2027-01-11T10:00');
  await leadRow.getByRole('button', { name: 'Save follow-up' }).click();
  await expect(page.getByText('Follow-up scheduled.', { exact: true })).toBeVisible();
  await expect(leadRow).toContainText('Send updated service checklist');

  const qualifiedLead = page.getByRole('row').filter({ hasText: 'Priya Menon' });
  await qualifiedLead.getByRole('button', { name: 'Convert to customer' }).click();
  await expect(page.getByText('Lead converted to customer.', { exact: true })).toBeVisible();
  await page.goto('/partner/customers');
  await expect(page.getByRole('row').filter({ hasText: 'Priya Menon' })).toBeVisible();
});

test('A7 customer and lead screens fit the supported viewports', async ({ browser }) => {
  for (const width of [375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('franchise-crm-api-mode', 'mock');
      localStorage.setItem('franchise-crm-mock-error-rate', '0');
      localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
    });
    for (const path of ['/partner/customers', '/partner/leads']) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${path} response`).toBe(200);
      await expect(page.locator('h1').first(), `${width}px ${path} heading`).toBeVisible();
      expect(
        await page.evaluate(() => document.body.scrollWidth > window.innerWidth),
        `${width}px ${path} horizontal overflow`,
      ).toBe(false);
      const unlabeledButtons = await page
        .locator('button')
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
            .filter((label) => !label),
        );
      expect(unlabeledButtons, `${width}px ${path} accessible button names`).toEqual([]);
    }
    await page.close();
  }
});

test('A8 partner requests an affordable commission withdrawal; admin previews rules and settles a payout batch', async ({
  browser,
}) => {
  const partnerContext = await browser.newContext();
  const page = await partnerContext.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  });
  page.on('dialog', (dialog) => dialog.accept());

  await page.goto('/partner/commissions');
  await expect(page.getByRole('heading', { name: 'Per-order commission statement' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Payout history' })).toBeVisible();
  await page.getByLabel('Amount (₹)').fill('50.00');
  await page.getByRole('button', { name: 'Request payout' }).click();
  await expect(
    page.getByText('Payout request submitted for finance review.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('table').last()).toContainText('requested');

  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  });
  await adminPage.goto('/admin/commissions');
  await expect(adminPage.getByRole('heading', { name: 'Default commission rates' })).toBeVisible();
  await expect(
    adminPage.getByRole('row').filter({ hasText: 'master distributor' }).first(),
  ).toBeVisible();
  await adminPage.getByRole('button', { name: 'Save commission rates' }).click();
  await expect(
    adminPage.getByText('Commission rates saved and audited.', { exact: true }),
  ).toBeVisible();
  await adminPage.getByLabel('Service price (₹)').fill('5000.00');
  await adminPage.getByRole('button', { name: 'Calculate preview' }).click();
  await expect(adminPage.getByText(/Estimated commission: ₹300\.00/)).toBeVisible();

  const scopedRuleForm = adminPage
    .locator('form')
    .filter({ has: adminPage.getByRole('heading', { name: 'Add a scoped commission rule' }) });
  await scopedRuleForm.getByLabel('Partner tier').selectOption('retailer');
  await scopedRuleForm.getByLabel('Service override').selectOption({ index: 1 });
  await scopedRuleForm.getByLabel('Plan override').selectOption({ index: 1 });
  await scopedRuleForm.getByLabel('Upline level').fill('1');
  await scopedRuleForm.getByLabel('Calculation').selectOption('flat');
  await scopedRuleForm.getByLabel('Rate (%) / amount (₹)').fill('125.00');
  await scopedRuleForm.getByRole('button', { name: 'Add rule to draft' }).click();
  await adminPage.getByRole('button', { name: 'Save commission rates' }).click();
  const previewForm = adminPage
    .locator('form')
    .filter({ has: adminPage.getByRole('button', { name: 'Calculate preview' }) });
  await previewForm.getByLabel('Partner tier').selectOption('retailer');
  await previewForm.getByLabel('Service override').selectOption({ index: 1 });
  await previewForm.getByLabel('Plan override').selectOption({ index: 1 });
  await previewForm.getByLabel('Upline level').fill('1');
  await adminPage.getByRole('button', { name: 'Calculate preview' }).click();
  await expect(adminPage.getByText(/Estimated commission: ₹125\.00/)).toBeVisible();

  await adminPage.goto('/admin/payouts');
  await expect(adminPage.locator('h1').first()).toHaveText('Payout runs');
  adminPage.on('dialog', (dialog) =>
    dialog.type() === 'prompt' ? dialog.accept('UTR-A8-PLAYWRIGHT') : dialog.accept(),
  );
  await adminPage.getByLabel('Minimum payout (₹)').fill('75.00');
  await adminPage.getByRole('button', { name: 'Save minimum' }).click();
  await expect(
    adminPage.getByText('Minimum payout saved and audited.', { exact: true }),
  ).toBeVisible();
  await adminPage.getByRole('button', { name: 'Build payout batch' }).click();
  await expect(adminPage.getByText(/Payout batch created with \d+ requests\./)).toBeVisible();
  const downloadPromise = adminPage.waitForEvent('download');
  await adminPage.getByRole('button', { name: 'Export bank-transfer CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('payout-batch-');
  await adminPage.getByRole('button', { name: 'Mark paid' }).first().click();
  await expect(adminPage.getByText('UTR-A8-PLAYWRIGHT', { exact: true })).toBeVisible();
  await partnerContext.close();
  await adminContext.close();
});

test('A8 commission and payout screens fit the supported viewports', async ({ browser }) => {
  for (const width of [375, 768, 1280]) {
    for (const [path, userId] of [
      ['/partner/commissions', '64a100000000000000000002'],
      ['/admin/commissions', '64a100000000000000000001'],
      ['/admin/payouts', '64a100000000000000000001'],
    ]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.addInitScript((user) => {
        localStorage.setItem('franchise-crm-api-mode', 'mock');
        localStorage.setItem('franchise-crm-mock-error-rate', '0');
        localStorage.setItem('franchise-crm-demo-user', user);
      }, userId);
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${path} response`).toBe(200);
      await expect(page.locator('h1').first(), `${width}px ${path} heading`).toBeVisible();
      expect(
        await page.evaluate(() => document.body.scrollWidth > window.innerWidth),
        `${width}px ${path} horizontal overflow`,
      ).toBe(false);
      const unlabeledButtons = await page
        .locator('button')
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
            .filter((label) => !label),
        );
      expect(unlabeledButtons, `${width}px ${path} accessible button names`).toEqual([]);
      await page.close();
    }
  }
});

test('A9 partner opens and follows a ticket; support replies and updates its status', async ({
  browser,
}) => {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    if (!localStorage.getItem('franchise-crm-demo-user'))
      localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  });

  await page.goto('/partner/support');
  await page.getByLabel('Subject').fill('A9 demo support request');
  await page.getByLabel('Category').selectOption('payments');
  await page.getByLabel('Details').fill('Please check transfer reference A9-123.');
  await page.getByRole('button', { name: 'Create ticket' }).click();
  await expect(page.getByText(/Support request created: TKT-26-\d+\./)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A9 demo support request' })).toBeVisible();
  await expect(page.getByText('Please check transfer reference A9-123.')).toBeVisible();
  await page.getByLabel('Add a reply').fill('The transaction date was 26 November.');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByText('Your reply was added to the ticket.')).toBeVisible();
  await expect(page.getByText('The transaction date was 26 November.')).toBeVisible();

  await page.evaluate(() =>
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001'),
  );
  await page.goto('/admin/tickets');
  const search = page.getByLabel('Search tickets');
  await search.fill('A9 demo support request');
  await page.getByRole('button', { name: 'Open conversation' }).click();
  await expect(page.getByText('The transaction date was 26 November.')).toBeVisible();
  await page.getByLabel('Support response').fill('Finance confirmed the transfer reference.');
  await page.getByRole('button', { name: 'Send response' }).click();
  await expect(page.getByText('Your reply was added to the ticket.')).toBeVisible();
  await expect(page.getByText('Finance confirmed the transfer reference.')).toBeVisible();
  await page.getByLabel(/Set status for ticket TKT-26-/).selectOption('resolved');
  await expect(page.getByText(/Ticket TKT-26-\d+ status updated\./)).toBeVisible();
  await page.close();
});

test('A9 partner support and admin ticket queue fit supported viewports', async ({ browser }) => {
  for (const width of [375, 768, 1280]) {
    for (const [path, userId] of [
      ['/partner/support', '64a100000000000000000002'],
      ['/admin/tickets', '64a100000000000000000001'],
    ]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.addInitScript((user) => {
        localStorage.setItem('franchise-crm-api-mode', 'mock');
        localStorage.setItem('franchise-crm-mock-error-rate', '0');
        localStorage.setItem('franchise-crm-demo-user', user);
      }, userId);
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${width}px ${path} response`).toBe(200);
      await expect(page.locator('h1').first(), `${width}px ${path} heading`).toBeVisible();
      if (path === '/admin/tickets' || path === '/partner/support')
        await expect(
          page.getByRole('row').nth(1),
          `${width}px ${path} seeded ticket`,
        ).toBeVisible();
      if (path === '/admin/tickets' && width === 375) {
        expect(
          await page
            .locator('.table-scroll')
            .evaluate((element) => element.scrollWidth > element.clientWidth),
          `${width}px ticket queue table remains available in its horizontal scroller`,
        ).toBe(true);
      }
      const dimensions = await page.evaluate(() => ({
        scrollWidth: document.body.scrollWidth,
        viewportWidth: window.innerWidth,
      }));
      expect(
        dimensions.scrollWidth > dimensions.viewportWidth,
        `${width}px ${path} horizontal overflow: ${JSON.stringify(dimensions)}`,
      ).toBe(false);
      const unlabeledButtons = await page
        .locator('button')
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
            .filter((label) => !label),
        );
      expect(unlabeledButtons, `${width}px ${path} accessible button names`).toEqual([]);
      await page.close();
    }
  }
});

test('customer can use a tokenized demo order link and retailer is required to change the first password', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/status#demo-order-650000000000000000000001');
  await expect(page.locator('.status-badge')).toContainText('submitted');
  await page.goto('/login');
  await page.getByRole('button', { name: /Retailer · retailer@servicenetwork.demo/ }).click();
  await expect(page).toHaveURL(/\/change-password\?forced=1$/);
  await page.getByLabel('Temporary password').fill('demo-password');
  await page.getByLabel('New password', { exact: true }).fill('AshaDemoPassword2026!');
  await page.getByLabel('Confirm new password', { exact: true }).fill('AshaDemoPassword2026!');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('status')).toContainText('Password updated');
  await page.getByRole('button', { name: 'Partner workspace' }).click();
  await expect(page).toHaveURL(/\/partner$/);
});

test('admin can approve a top-up, save GST settings, export a report, and inspect its audit trail', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    if (!sessionStorage.getItem('admin-settings-demo-store-reset')) {
      localStorage.removeItem('franchise-crm-demo-store');
      sessionStorage.setItem('admin-settings-demo-store-reset', '1');
    }
  });
  await page.goto('/admin/login');
  await page.getByRole('button', { name: /Super administrator/ }).click();
  await page.getByLabel('Authenticator code').fill('123456');
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/wallet/topups');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Approve' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm approval' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Top-up approved' })).toBeVisible();
  await page.goto('/admin/settings');
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeEnabled();
  await expect(page.getByLabel('First response SLA (hours)')).toBeEditable();
  await page.getByLabel('Invoice number format').fill('{PREFIX}/{FY}/{SEQ}');
  await page
    .getByLabel('Application received email')
    .fill('We received your application, {{businessName}}.');
  await page.getByLabel('First response SLA (hours)').fill('12');
  await page.getByLabel('Resolution SLA (hours)').fill('48');
  await expect(page.getByLabel('First response SLA (hours)')).toHaveValue('12');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(
    page.getByText('Company settings saved and audited.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Portal settings' })).toBeVisible();
  await expect(page.getByLabel('First response SLA (hours)')).toHaveValue('12');
  await page.goto('/admin/reports');
  await expect(page.getByRole('heading', { name: 'Orders by status' })).toBeVisible();
  await expect(page.getByText('150', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Partner activity' }).click();
  await expect(page.getByRole('heading', { name: 'Partner activity' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Kapoor Business Services' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export partner activity CSV' }).click();
  const reportFile = await download;
  expect(reportFile.suggestedFilename()).toBe('franchise-demo-report.csv');
  expect(await readFile((await reportFile.path())!, 'utf8')).toContain('Kapoor Business Services');
  await page.goto('/admin/audit');
  await expect(page.getByText('settings.updated')).toBeVisible();
  await page.getByLabel('Actor user ID').fill('64a100000000000000000001');
  await page.getByLabel('Record type or ID').fill('application');
  await page.getByLabel('From date').fill('2026-09-12');
  await page.getByLabel('To date').fill('2026-09-12');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByText('application.reviewed')).toBeVisible();
  await expect(page.getByText('settings.updated')).toHaveCount(0);

  await page.goto('/admin/users');
  await page.getByLabel('Full name').fill('A11 Demo Operations User');
  await page.getByLabel('Email address', { exact: true }).fill('a11.demo.ops@example.demo');
  await page.getByLabel('Password', { exact: true }).fill('TemporaryPass2026!');
  await page.getByLabel('Role').first().selectOption({ label: 'Operations administrator' });
  await page.getByRole('button', { name: 'Create user' }).click();
  await expect(page.getByText('User created.', { exact: true })).toBeVisible();
  const userRow = page.locator('tr').filter({ hasText: 'a11.demo.ops@example.demo' });
  await userRow
    .getByLabel('Role a11.demo.ops@example.demo')
    .selectOption({ label: 'Finance administrator' });
  await userRow.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Role assignment saved.', { exact: true })).toBeVisible();
  await userRow.getByRole('button', { name: 'Disable' }).click();
  await expect(userRow).toContainText('Disabled');
});

test('A12 admins edit learning, publish marketing and announcements, and partners consume them', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  });
  await page.goto('/admin/content');
  await expect(
    page.getByRole('heading', { name: 'Learning and marketing content', level: 1 }),
  ).toBeVisible();

  const lesson = page.locator('.growth-card').filter({ hasText: 'First customer conversation' });
  await lesson.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Title', { exact: true }).fill('A12 Customer conversation essentials');
  await page.getByLabel('Lesson text or download copy').fill('Record customer needs and consent.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Content changes saved.', { exact: true })).toBeVisible();

  await page.getByLabel('Content type').selectOption('announcement');
  await page.getByLabel('Title', { exact: true }).fill('A12 Partner Notice');
  await page
    .getByLabel('Lesson text or download copy')
    .fill('Updated training materials are available.');
  await page.getByRole('button', { name: 'Save content' }).click();
  await expect(page.getByText('Content created.', { exact: true })).toBeVisible();

  await page.getByLabel('Content type').selectOption('marketing');
  await page.getByLabel('Title', { exact: true }).fill('A12 Outreach Pack');
  await page
    .getByLabel('Lesson text or download copy')
    .fill('A reviewed message for local customers.');
  await page.getByLabel('Download filename').fill('a12-outreach-pack.txt');
  await page.getByLabel('Publication status').selectOption('draft');
  await page.getByRole('button', { name: 'Save content' }).click();
  await expect(page.getByText('Content created.', { exact: true })).toBeVisible();
  const draft = page.locator('.growth-card').filter({ hasText: 'A12 Outreach Pack' });
  await draft.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Publication status updated.', { exact: true })).toBeVisible();

  await page.evaluate(() =>
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002'),
  );
  await page.goto('/partner/learn');
  await expect(
    page.getByRole('heading', { name: 'A12 Customer conversation essentials' }),
  ).toBeVisible();
  const asset = page.locator('.growth-resource').filter({ hasText: 'A12 Outreach Pack' });
  await expect(asset).toBeVisible();
  const download = page.waitForEvent('download');
  await asset.getByRole('button', { name: 'Download copy' }).click();
  expect((await download).suggestedFilename()).toBe('a12-outreach-pack.txt');
  await page.goto('/partner/notices');
  await expect(page.getByText('A12 Partner Notice')).toBeVisible();
});

test('partner and admin dashboards expose shared, responsive summary regions', async ({ page }) => {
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

  for (const [path, regionName, expectedLinks] of [
    ['/partner', 'Partner account snapshot', ['/partner/orders', '/partner/wallet']],
    ['/admin', 'Operations snapshot', ['/admin/orders', '/admin/partners']],
  ] as const) {
    await page.goto(path);
    const summary = page.getByRole('region', { name: regionName });
    await expect(summary).toBeVisible();
    for (const width of [375, 768, 1280, 1728]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `${path} should not overflow at ${width}px`,
      ).toBe(true);
      for (const href of expectedLinks)
        await expect(summary.locator(`a[href="${href}"]`)).toBeVisible();
    }
  }
});
