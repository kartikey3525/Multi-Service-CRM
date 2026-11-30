import { expect, test } from '@playwright/test';

type QueueQuery = { status: string; page: number; pageSize: number };

const financeUser = {
  user: {
    id: '6a4000000000000000000001',
    email: 'finance@example.test',
    permissions: ['wallet.read', 'wallet.topup_approve'],
  },
  session: { expiresAt: '2026-12-31T00:00:00.000Z' },
};

function queueRow(id: string, status: string, reference: string) {
  return {
    id,
    partnerId: '6a2000000000000000000001',
    partnerName: 'Kapoor Business Services',
    walletId: '6a3000000000000000000001',
    amountPaise: 500000,
    paymentDate: '2026-11-27T00:00:00.000Z',
    reference,
    status,
    createdAt: '2026-11-27T10:00:00.000Z',
  };
}

async function useApiMode(page: import('@playwright/test').Page) {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
}

test('finance queue uses server status filters and paginates from the API response', async ({
  page,
}) => {
  const queries: QueueQuery[] = [];
  const unexpectedMutations: string[] = [];
  await useApiMode(page);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      (url.pathname.startsWith('/api/v1/admin/wallet/topups') && request.method() !== 'GET') ||
      url.pathname.startsWith('/api/v1/admin/ledger')
    ) {
      unexpectedMutations.push(`${request.method()} ${url.pathname}`);
    }
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: financeUser });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/topups') {
      const query = {
        status: url.searchParams.get('status') ?? '',
        page: Number(url.searchParams.get('page')),
        pageSize: Number(url.searchParams.get('pageSize')),
      };
      queries.push(query);
      if (query.status === 'approved') {
        await route.fulfill({
          json: {
            items: [queueRow('6a1000000000000000000003', 'approved', 'BANK-APPROVED-3')],
            total: 1,
            page: 1,
            pageSize: 25,
          },
        });
        return;
      }
      const second = query.page === 2;
      await route.fulfill({
        json: {
          items: [
            queueRow(
              second ? '6a1000000000000000000002' : '6a1000000000000000000001',
              'pending',
              second ? 'BANK-PAGE-2' : 'BANK-PAGE-1',
            ),
          ],
          total: 26,
          page: query.page,
          pageSize: 25,
        },
      });
      return;
    }
    await route.fulfill({ status: 404, json: { message: `Unexpected route: ${url.pathname}` } });
  });

  await page.goto('/admin/wallet/topups');
  await expect(page.getByRole('row').filter({ hasText: 'BANK-PAGE-1' })).toBeVisible();
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'BANK-PAGE-2' })).toBeVisible();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();

  await page.getByLabel('Filter top-ups').selectOption('approved');
  await expect(page.getByRole('row').filter({ hasText: 'BANK-APPROVED-3' })).toBeVisible();
  await expect(page.getByText('Page 1 of 1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  expect(queries.slice(-3)).toEqual([
    { status: 'all', page: 1, pageSize: 25 },
    { status: 'all', page: 2, pageSize: 25 },
    { status: 'approved', page: 1, pageSize: 25 },
  ]);
  expect(unexpectedMutations).toEqual([]);
});

test('finance queue shows a clear empty state for a server-filtered page', async ({ page }) => {
  await useApiMode(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: financeUser });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/topups') {
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    await route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });

  await page.goto('/admin/wallet/topups');
  await page.getByLabel('Filter top-ups').selectOption('approved');
  await expect(page.getByText('No top-up requests match this filter.')).toBeVisible();
  await expect(page.getByText('Page 1 of 1')).toBeVisible();
});

test('finance queue reports read failures without showing stale records', async ({ page }) => {
  await useApiMode(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: financeUser });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/topups') {
      await route.fulfill({ status: 503, json: { message: 'Finance queue unavailable.' } });
      return;
    }
    await route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });

  await page.goto('/admin/wallet/topups');
  await expect(page.locator('main [role="alert"]')).toContainText('Finance queue unavailable.');
  await expect(page.getByRole('row').filter({ hasText: 'BANK-' })).toHaveCount(0);
});

test('finance queue reserves table space while the first page is loading', async ({ page }) => {
  await useApiMode(page);
  let releaseQueue!: () => void;
  const queueGate = new Promise<void>((resolve) => {
    releaseQueue = resolve;
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: financeUser });
      return;
    }
    if (url.pathname === '/api/v1/admin/wallet/topups') {
      await queueGate;
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
      return;
    }
    await route.fulfill({ status: 404, json: { message: 'Unexpected route' } });
  });

  await page.goto('/admin/wallet/topups');
  const queueTable = page.getByRole('table').filter({ has: page.locator('.table-skeleton-row') });
  const queueSummary = page.getByRole('region', { name: 'Top-up queue summary' });
  await expect(queueTable).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.table-skeleton-row')).toHaveCount(4);
  await expect(queueSummary).toHaveAttribute('aria-busy', 'true');
  await expect(queueSummary.getByRole('status')).toHaveText('Loading top-up summary…');
  await expect(queueSummary.locator('.topup-summary-skeleton')).toHaveCount(3);
  await expect(page.getByText('No top-up requests', { exact: false })).toHaveCount(0);

  releaseQueue();
  await expect(page.getByText('No top-up requests', { exact: true })).toBeVisible();
  await expect(page.locator('.table-skeleton-row')).toHaveCount(0);
  await expect(queueSummary).toHaveAttribute('aria-busy', 'false');
  await expect(queueSummary.locator('.topup-summary-skeleton')).toHaveCount(0);
});
