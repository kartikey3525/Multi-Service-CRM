import { expect, test } from '@playwright/test';

const admin = {
  user: {
    id: '6a4000000000000000000001',
    email: 'finance@example.test',
    permissions: ['wallet.read'],
  },
  session: { expiresAt: '2026-12-31T00:00:00.000Z' },
};

const alerts = [
  {
    id: '6a9000000000000000000001',
    partnerId: '6a2000000000000000000001',
    walletId: '6a3000000000000000000001',
    kind: 'balance_mismatch',
    details: { storedBalancePaise: 1500, derivedBalancePaise: 1300 },
    firstSeenAt: '2026-11-30T10:00:00.000Z',
    lastSeenAt: '2026-11-30T10:00:00.000Z',
  },
  {
    id: '6a9000000000000000000002',
    partnerId: '6a2000000000000000000001',
    walletId: '6a3000000000000000000001',
    kind: 'missing_business_record',
    details: {
      referenceType: 'topup',
      referenceId: '6a5000000000000000000001',
      problem: 'status_not_approved',
    },
    firstSeenAt: '2026-11-30T10:00:00.000Z',
    lastSeenAt: '2026-11-30T10:00:00.000Z',
  },
];

async function useLiveApi(page: import('@playwright/test').Page) {
  await page.addInitScript(() => localStorage.setItem('franchise-crm-api-mode', 'http'));
}

test('finance reconciliation runs read-only, displays alerts and fits supported widths', async ({
  page,
}) => {
  await useLiveApi(page);
  let runCount = 0;
  let releaseContinue!: () => void;
  const continueGate = new Promise<void>((resolve) => {
    releaseContinue = resolve;
  });
  const runBodies: unknown[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: admin });
    } else if (url.pathname === '/api/v1/admin/ledger') {
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    } else if (url.pathname === '/api/v1/admin/wallet/reconciliation/alerts') {
      await route.fulfill({ json: { items: alerts, total: alerts.length, page: 1, pageSize: 25 } });
    } else if (
      url.pathname === '/api/v1/admin/wallet/reconciliation/run' &&
      req.method() === 'POST'
    ) {
      runCount += 1;
      runBodies.push(req.postDataJSON());
      if (runCount === 2) await continueGate;
      await route.fulfill({
        status: 201,
        json: {
          runId: `reconciliation-${runCount}`,
          scannedWallets: 1,
          scannedLedgerEntries: 4,
          alertCount: 5,
          byKind: {
            balance_mismatch: 1,
            orphan_hold: 1,
            duplicate_reference: 1,
            missing_business_record: 2,
          },
          incompleteWalletIds: [],
          unverifiableOrderReferences: [{ walletId: alerts[0]!.walletId, referenceId: 'order-1' }],
          continuation: runCount === 1 ? '6a3000000000000000000002' : null,
        },
      });
    } else {
      await route.fulfill({ status: 404, json: { message: `Unexpected route: ${url.pathname}` } });
    }
  });

  await page.setViewportSize({ width: 375, height: 860 });
  await page.goto('/admin/ledger');
  await expect(page.getByRole('heading', { name: 'Wallet reconciliation' })).toBeVisible();
  await expect(page.getByText('₹15.00 stored · ₹13.00 from ledger')).toBeVisible();
  await page.getByRole('button', { name: 'Run reconciliation' }).click();
  await expect(page.locator('.reconciliation-summary')).toContainText('5 alerts');
  await expect(
    page.getByText('topup 6a5000000000000000000001 · record is not approved'),
  ).toBeVisible();
  await expect(page.getByText(/1 order references could not be verified/)).toBeVisible();
  expect(runCount).toBe(1);
  await page.getByRole('button', { name: 'Continue next batch' }).click();
  await expect(page.getByRole('status').first()).toContainText(
    'Checking wallet and ledger records…',
  );
  await expect(page.getByText(/Checked 1 wallets in this pass/)).toHaveCount(0);
  releaseContinue();
  await expect(page.getByText(/Checked 1 wallets in this pass/)).toBeVisible();
  expect(runBodies).toEqual([{}, { afterWalletId: '6a3000000000000000000002' }]);
  for (const width of [375, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 860 });
    await expect(page.getByRole('heading', { name: 'Wallet reconciliation' })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
});

test('reconciliation permission and network errors remain visible with retry', async ({ page }) => {
  await useLiveApi(page);
  let failRun = true;
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/api/v1/auth/me') await route.fulfill({ json: admin });
    else if (url.pathname === '/api/v1/admin/ledger')
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    else if (url.pathname === '/api/v1/admin/wallet/reconciliation/alerts')
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    else if (url.pathname === '/api/v1/admin/wallet/reconciliation/run') {
      if (failRun) await route.fulfill({ status: 403, json: { message: 'Permission denied.' } });
      else
        await route.fulfill({ status: 503, json: { message: 'Reconciliation is unavailable.' } });
    } else await route.fulfill({ status: 404, json: { message: 'Unexpected route.' } });
  });
  await page.goto('/admin/ledger');
  await expect(page.getByRole('heading', { name: 'Wallet reconciliation' })).toBeVisible();
  await page.getByRole('button', { name: 'Run reconciliation' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText('Permission denied.');
  failRun = false;
  await page.getByRole('button', { name: 'Retry reconciliation' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText('Reconciliation is unavailable.');
});

test('reconciliation explains manual follow-up when a bounded pass reaches a safety cap', async ({
  page,
}) => {
  await useLiveApi(page);
  let pass = 0;
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/api/v1/auth/me') await route.fulfill({ json: admin });
    else if (url.pathname === '/api/v1/admin/ledger')
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    else if (url.pathname === '/api/v1/admin/wallet/reconciliation/alerts')
      await route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 25 } });
    else if (url.pathname === '/api/v1/admin/wallet/reconciliation/run') {
      pass += 1;
      await route.fulfill({
        status: 201,
        json: {
          runId: `bounded-${pass}`,
          scannedWallets: 1,
          scannedLedgerEntries: pass === 1 ? 500 : 0,
          walletResults: [
            {
              walletId: '6a3000000000000000000003',
              partnerId: '6a2000000000000000000003',
              storedBalancePaise: 1,
              derivedBalancePaise: null,
              heldPaise: 0,
              complete: false,
              matches: null,
            },
          ],
          alertCount: pass === 1 ? 0 : 500,
          byKind: {
            balance_mismatch: 0,
            orphan_hold: 0,
            duplicate_reference: 0,
            missing_business_record: pass === 1 ? 0 : 500,
          },
          incompleteWalletIds: ['6a3000000000000000000003'],
          unverifiableOrderReferences: [],
          entryLimitReached: pass === 1,
          alertLimitReached: pass === 2,
          continuation: '6a3000000000000000000003',
        },
      });
    } else await route.fulfill({ status: 404, json: { message: 'Unexpected route.' } });
  });

  await page.goto('/admin/ledger');
  await page.getByRole('button', { name: 'Run reconciliation' }).click();
  await expect(page.getByText(/500-entry safety cap stopped a balance comparison/)).toBeVisible();
  await page.getByRole('button', { name: 'Continue next batch' }).click();
  await expect(page.getByText(/500-alert safety cap was reached/)).toBeVisible();
});
