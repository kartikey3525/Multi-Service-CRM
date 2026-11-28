import { expect, test } from '@playwright/test';

const topupId = '6a1000000000000000000001';

function financeFixtures(withProof = true) {
  const topup = {
    id: topupId,
    partnerId: '6a2000000000000000000001',
    partnerName: 'Kapoor Business Services',
    walletId: '6a3000000000000000000001',
    amountPaise: 500000,
    paymentDate: '2026-11-27T00:00:00.000Z',
    reference: 'BANK-TEST-108',
    status: 'pending',
    ...(withProof ? { proof: { contentType: 'image/png', sizeBytes: 8 } } : {}),
    createdAt: '2026-11-27T10:00:00.000Z',
  };

  return { topup };
}

async function openFinanceQueue(page, proofStatus = 200, withProof = true) {
  const { topup } = financeFixtures(withProof);
  const proofRequests: string[] = [];

  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'http');
  });

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({
        json: {
          user: {
            id: '6a4000000000000000000001',
            email: 'finance@example.test',
            permissions: ['wallet.read', 'wallet.topup_approve'],
          },
          session: { expiresAt: '2026-12-31T00:00:00.000Z' },
        },
      });
      return;
    }

    if (url.pathname === '/api/v1/admin/wallet/topups') {
      await route.fulfill({ json: { items: [topup], total: 1, page: 1, pageSize: 50 } });
      return;
    }

    if (url.pathname === `/api/v1/admin/wallet/topups/${topupId}`) {
      await route.fulfill({ json: { topup, history: [] } });
      return;
    }

    if (url.pathname === `/api/v1/admin/wallet/topups/${topupId}/proof`) {
      proofRequests.push(url.pathname);
      if (proofStatus !== 200) {
        await route.fulfill({
          status: proofStatus,
          json: { message: 'Top-up proof is unavailable.' },
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        headers: {
          'content-disposition': 'attachment; filename="wallet-topup-proof"',
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
        },
        body: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      });
      return;
    }

    await route.fulfill({
      status: 404,
      json: { message: `Unexpected API route: ${url.pathname}` },
    });
  });

  await page.goto('/admin/wallet/topups');
  await expect(page.getByRole('heading', { name: 'Top-up review queue' })).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'BANK-TEST-108' });
  await expect(row).toBeVisible();
  if (withProof) await expect(row).toContainText('image/png · private');
  else await expect(row).toContainText('No proof attached');
  await row.getByRole('button', { name: 'Review details' }).click();
  const detail = page.getByRole('complementary', { name: 'Top-up request details' });
  await expect(detail.getByRole('heading', { name: 'BANK-TEST-108' })).toBeVisible();
  return { detail, proofRequests };
}

test('finance downloads proof only through the authenticated private endpoint', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 840 });
  const { detail, proofRequests } = await openFinanceQueue(page);

  const download = page.waitForEvent('download');
  await detail.getByRole('button', { name: 'Download private proof' }).click();
  const file = await download;

  expect(file.suggestedFilename()).toBe('wallet-topup-proof.png');
  expect(proofRequests).toEqual([`/api/v1/admin/wallet/topups/${topupId}/proof`]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await expect(detail.getByRole('alert')).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Approve top-up' })).toBeVisible();
});

test('finance sees a recoverable error when private proof retrieval fails', async ({ page }) => {
  const { detail, proofRequests } = await openFinanceQueue(page, 404);

  await detail.getByRole('button', { name: 'Download private proof' }).click();

  await expect(detail.getByRole('alert')).toHaveText('Top-up proof is unavailable.');
  expect(proofRequests).toEqual([`/api/v1/admin/wallet/topups/${topupId}/proof`]);
});

test('finance does not offer proof download when the request has no proof', async ({ page }) => {
  const { detail, proofRequests } = await openFinanceQueue(page, 200, false);

  await expect(detail.getByText('No proof attached', { exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Download private proof' })).toHaveCount(0);
  expect(proofRequests).toEqual([]);
});
