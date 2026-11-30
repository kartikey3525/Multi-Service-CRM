import { expect, test } from '@playwright/test';

const admin = {
  user: {
    id: '6a4000000000000000000001',
    email: 'finance@example.test',
    permissions: ['wallet.read', 'wallet.adjust'],
  },
  session: { expiresAt: '2026-12-31T00:00:00.000Z' },
};

function ledgerRow(index: number) {
  return {
    _id: `6a50000000000000000000${String(index).padStart(2, '0')}`,
    partnerId: '6a2000000000000000000001',
    walletId: '6a3000000000000000000001',
    type: index % 2 ? 'credit' : 'debit',
    amountPaise: 125000 + index,
    balanceAfterPaise: 900000 + index,
    referenceType: 'topup',
    referenceId: `6a60000000000000000000${String(index).padStart(2, '0')}`,
    description: index === 1 ? 'Partner top-up credit' : `Order debit ${index}`,
    createdAt: '2026-11-28T00:00:00.000Z',
  };
}

async function useLiveApi(page: import('@playwright/test').Page) {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
}

async function fulfillAdjacentFinanceRead(route: import('@playwright/test').Route, url: URL) {
  if (route.request().method() !== 'GET') return false;
  if (url.pathname === '/api/v1/admin/wallet/adjustments/targets') {
    await route.fulfill({ json: { items: [] } });
    return true;
  }
  if (url.pathname === '/api/v1/admin/wallet/adjustments') {
    await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    return true;
  }
  if (url.pathname === '/api/v1/admin/wallet/reconciliation/alerts') {
    await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    return true;
  }
  return false;
}

test('admin ledger uses API filters and pagination without exposing mutation actions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await useLiveApi(page);
  const queries: URL[] = [];
  const unexpectedRequests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/v1/admin/ledger') {
      if (request.method() !== 'GET')
        unexpectedRequests.push(`${request.method()} ${url.pathname}`);
    } else if (url.pathname.startsWith('/api/v1/admin/wallet/') && request.method() === 'GET') {
      // The ledger page also loads adjacent read-only adjustment and
      // reconciliation panels; these are not ledger mutations.
    } else if (url.pathname.startsWith('/api/v1/') && url.pathname !== '/api/v1/auth/me') {
      unexpectedRequests.push(`${request.method()} ${url.pathname}`);
    }
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: admin });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      queries.push(url);
      const pageNumber = Number(url.searchParams.get('page'));
      await route.fulfill({
        json: {
          items: [ledgerRow(pageNumber)],
          total: url.searchParams.get('q') === 'top-up' ? 1 : 26,
          page: pageNumber,
          pageSize: 25,
        },
      });
      return;
    }
    if (await fulfillAdjacentFinanceRead(route, url)) return;
    await route.fulfill({ status: 404, json: { message: `Unexpected route: ${url.pathname}` } });
  });

  await page.goto('/admin/ledger');
  await expect(page.getByRole('heading', { name: 'Ledger entries' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Partner top-up credit' })).toBeVisible();
  const ledgerPages = page.getByRole('navigation', { name: 'Ledger pages' });
  await expect(ledgerPages.getByText('Page 1 of 2')).toBeVisible();
  await ledgerPages.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Order debit 2' })).toBeVisible();
  await expect(ledgerPages.getByText('Page 2 of 2')).toBeVisible();
  await ledgerPages.getByRole('button', { name: 'Previous page' }).click();
  await page.getByLabel('Search ledger').fill('top-up');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Partner top-up credit' })).toBeVisible();
  await expect(ledgerPages.getByText('Page 1 of 1')).toBeVisible();
  await page.getByLabel('Entry type').selectOption('credit');
  await expect(page.getByRole('row').filter({ hasText: 'Partner top-up credit' })).toBeVisible();
  await expect(ledgerPages.getByRole('button', { name: 'Next page' })).toBeDisabled();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export this page (CSV)' }).click();
  expect((await download).suggestedFilename()).toBe('wallet-ledger.csv');
  expect(
    queries.map((url) => [url.searchParams.get('page'), url.searchParams.get('pageSize')]),
  ).toEqual([
    ['1', '25'],
    ['2', '25'],
    ['1', '25'],
    ['1', '25'],
    ['1', '25'],
  ]);
  expect(queries.at(-1)?.searchParams.get('q')).toBe('top-up');
  expect(queries.at(-1)?.searchParams.get('type')).toBe('credit');
  expect(unexpectedRequests).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('admin ledger presents a useful empty state and bounded pagination', async ({ page }) => {
  await useLiveApi(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: admin });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    if (await fulfillAdjacentFinanceRead(route, url)) return;
    await route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });
  await page.goto('/admin/ledger');
  await expect(page.getByText('No ledger entries match these filters.')).toBeVisible();
  const ledgerPages = page.getByRole('navigation', { name: 'Ledger pages' });
  await expect(ledgerPages.getByText('Page 1 of 1')).toBeVisible();
  await expect(ledgerPages.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await expect(ledgerPages.getByRole('button', { name: 'Next page' })).toBeDisabled();
});

test('admin ledger reports read failures with a retry action', async ({ page }) => {
  await useLiveApi(page);
  let attempts = 0;
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: admin });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      attempts += 1;
      await route.fulfill({ status: 503, json: { message: 'Ledger is unavailable.' } });
      return;
    }
    if (await fulfillAdjacentFinanceRead(route, url)) return;
    await route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });
  await page.goto('/admin/ledger');
  await expect(page.locator('main [role="alert"]')).toContainText('Ledger is unavailable.');
  await page.getByRole('button', { name: 'Retry loading ledger' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText('Ledger is unavailable.');
  expect(attempts).toBe(2);
});

test('admin ledger ignores a stale response after a newer filter request', async ({ page }) => {
  await useLiveApi(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: admin });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      const query = url.searchParams.get('q');
      if (!query) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        await route.fulfill({
          json: { items: [ledgerRow(2)], total: 1, page: 1, pageSize: 25 },
        });
        return;
      }
      await route.fulfill({
        json: {
          items: [{ ...ledgerRow(1), description: 'Partner top-up credit' }],
          total: 1,
          page: 1,
          pageSize: 25,
        },
      });
      return;
    }
    if (await fulfillAdjacentFinanceRead(route, url)) return;
    await route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });

  await page.goto('/admin/ledger');
  await page.getByLabel('Search ledger').fill('top-up');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Partner top-up credit' })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole('row').filter({ hasText: 'Partner top-up credit' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Order debit 2' })).toHaveCount(0);
});

test('admin ledger surfaces 401 and 403 permission responses', async ({ page }) => {
  await useLiveApi(page);
  let deniedStatus: 401 | 403 = 401;
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: admin });
      return;
    }
    if (url.pathname === '/api/v1/admin/ledger') {
      await route.fulfill({
        status: deniedStatus,
        json: {
          message:
            deniedStatus === 401
              ? 'Your finance session has expired.'
              : 'Ledger permission denied.',
        },
      });
      return;
    }
    if (await fulfillAdjacentFinanceRead(route, url)) return;
    await route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });

  await page.goto('/admin/ledger');
  await expect(page.locator('main [role="alert"]')).toContainText('finance session has expired');
  deniedStatus = 403;
  await page.reload();
  await expect(page.locator('main [role="alert"]')).toContainText('Ledger permission denied.');
});
