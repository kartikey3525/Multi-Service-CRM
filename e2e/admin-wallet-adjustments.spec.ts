import { expect, test } from '@playwright/test';

const financeAdmin = {
  user: {
    id: '6a4000000000000000000001',
    email: 'finance@example.test',
    permissions: ['wallet.read', 'wallet.adjust'],
  },
  session: { expiresAt: '2026-12-31T00:00:00.000Z' },
};

const partnerId = '6a2000000000000000000001';
const adjustmentId = '6a7000000000000000000001';

function adjustment(status: 'pending' | 'approved' = 'pending') {
  return {
    id: adjustmentId,
    partnerId,
    walletId: '6a3000000000000000000001',
    direction: 'credit',
    reasonCode: 'manual_credit',
    amountPaise: 1250,
    note: 'Correct a test balance',
    status,
    requestedByUserId: financeAdmin.user.id,
    approvedByUserId: status === 'approved' ? '6a4000000000000000000002' : null,
    approvedAt: status === 'approved' ? '2026-11-30T10:00:00.000Z' : null,
    createdAt: '2026-11-30T09:00:00.000Z',
  };
}

async function useLiveApi(page: import('@playwright/test').Page) {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
}

test('finance admins request and separately approve a wallet adjustment', async ({ page }) => {
  await useLiveApi(page);
  await page.setViewportSize({ width: 375, height: 860 });
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  let current = adjustment();
  let authenticatedUserId = financeAdmin.user.id;
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({
        json: { ...financeAdmin, user: { ...financeAdmin.user, id: authenticatedUserId } },
      });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/reconciliation/alerts') {
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/adjustments/targets') {
      await route.fulfill({
        json: {
          items: [
            {
              partnerId,
              partnerCode: 'SN-R-1001',
              partnerName: 'Asha Services',
              city: 'Pune',
              tier: 'retailer',
              balancePaise: 50000,
              currency: 'INR',
            },
          ],
        },
      });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/adjustments') {
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        calls.push({ method: request.method(), path: url.pathname, body });
        current = { ...current, ...body, id: adjustmentId, status: 'pending' };
        await route.fulfill({ status: 201, json: { adjustment: current } });
        return;
      }
      calls.push({ method: request.method(), path: url.pathname });
      await route.fulfill({ json: { items: [current], total: 1, page: 1, pageSize: 25 } });
      return;
    }
    if (url.pathname === `/api/v1/admin/wallet/adjustments/${adjustmentId}/approve`) {
      calls.push({ method: request.method(), path: url.pathname });
      current = { ...current, status: 'approved' };
      await route.fulfill({
        status: 201,
        json: {
          adjustment: current,
          wallet: { balancePaise: 51250, currency: 'INR' },
          ledgerEntry: { id: '6a8000000000000000000001', amountPaise: 1250 },
          replay: false,
        },
      });
      return;
    }
    await route.fulfill({ status: 404, json: { message: `Unexpected route: ${url.pathname}` } });
  });

  await page.goto('/admin/ledger');
  await expect(page.getByRole('heading', { name: 'Wallet adjustments' })).toBeVisible();
  await page.getByLabel('Partner wallet').selectOption(partnerId);
  await page.getByLabel('Direction').selectOption('credit');
  await page.getByLabel('Reason code').selectOption('manual_credit');
  await page.getByLabel('Amount (₹)').fill('12.50');
  await page.getByLabel('Finance note').fill('Correct a test balance');
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(
    page.locator('main [role="status"]').filter({ hasText: 'A different finance admin' }),
  ).toBeVisible();
  expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
    partnerId,
    direction: 'credit',
    reasonCode: 'manual_credit',
    amountPaise: 1250,
    note: 'Correct a test balance',
  });

  authenticatedUserId = '6a4000000000000000000002';
  await page.reload();
  await page.getByRole('button', { name: 'Approve adjustment' }).click();
  await expect(page.getByRole('dialog')).toContainText('Apply ₹12.50');
  await page.getByRole('button', { name: 'Approve adjustment' }).last().click();
  await expect(
    page.locator('main [role="status"]').filter({ hasText: 'approved and posted' }),
  ).toBeVisible();
  await expect(page.getByText('approved', { exact: true })).toBeVisible();
  expect(calls.some((call) => call.path.endsWith('/approve'))).toBe(true);
  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 860 });
    await expect(page.getByRole('heading', { name: 'Wallet adjustments' })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
});

test('wallet adjustment form is permission-gated and shows actionable error states', async ({
  page,
}) => {
  await useLiveApi(page);
  let permissions = ['wallet.read'];
  let failList = false;
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({
        json: { ...financeAdmin, user: { ...financeAdmin.user, permissions } },
      });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/reconciliation/alerts') {
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/adjustments/targets') {
      await route.fulfill({ json: { items: [] } });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/adjustments') {
      if (failList) {
        await route.fulfill({ status: 503, json: { message: 'Adjustment queue unavailable.' } });
      } else {
        await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      }
      return;
    }
    await route.fulfill({ status: 404, json: { message: `Unexpected route: ${url.pathname}` } });
  });
  await page.goto('/admin/ledger');
  await expect(page.getByRole('heading', { name: 'Wallet adjustments' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0);

  permissions = ['wallet.read', 'wallet.adjust'];
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Wallet adjustments' })).toBeVisible();
  await expect(page.getByText('No adjustment requests yet.')).toBeVisible();

  failList = true;
  await page.reload();
  await expect(page.locator('main [role="alert"]')).toContainText('Adjustment queue unavailable.');
  await page.getByRole('button', { name: 'Retry adjustments' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText('Adjustment queue unavailable.');
});

test('independent finance admins reject a pending request with a recorded reason and no ledger write', async ({
  page,
}) => {
  await useLiveApi(page);
  await page.setViewportSize({ width: 375, height: 860 });
  let rejected = false;
  const actions: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({
        json: {
          ...financeAdmin,
          user: { ...financeAdmin.user, id: '6a4000000000000000000002' },
        },
      });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      actions.push(request.method() === 'GET' ? 'ledger-read' : 'ledger-write');
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/adjustments/targets') {
      await route.fulfill({ json: { items: [] } });
      return;
    }
    if (url.pathname.endsWith('/reject') && request.method() === 'POST') {
      const body = request.postDataJSON() as { reason: string };
      actions.push(`reject:${body.reason}`);
      rejected = true;
      await route.fulfill({
        status: 201,
        json: {
          adjustment: {
            ...adjustment('rejected'),
            decisionNote: body.reason,
          },
        },
      });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/adjustments') {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              ...adjustment(rejected ? 'rejected' : 'pending'),
              requestedByUserId: financeAdmin.user.id,
              decisionNote: rejected ? 'Duplicate request; no ledger write.' : null,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 25,
          adjustment: {
            ...adjustment('rejected'),
            decisionNote: 'Duplicate request; no ledger write.',
          },
        },
      });
      return;
    }
    await route.fulfill({ status: 404, json: { message: `Unexpected route: ${url.pathname}` } });
  });

  await page.goto('/admin/ledger');
  await page.getByRole('button', { name: 'Reject request' }).click();
  await expect(page.getByRole('dialog')).toContainText('without changing the wallet or ledger');
  await page.getByLabel('Reason for rejection').fill('Duplicate request; no ledger write.');
  await page.getByRole('button', { name: 'Reject request' }).last().click();
  await expect(
    page.locator('main [role="status"]').filter({ hasText: 'No wallet or ledger entry' }),
  ).toBeVisible();
  await expect(page.getByText('rejected', { exact: true })).toBeVisible();
  expect(actions).toContain('reject:Duplicate request; no ledger write.');
  expect(actions).not.toContain('ledger-write');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
