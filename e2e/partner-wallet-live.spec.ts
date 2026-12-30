import { expect, test } from '@playwright/test';

test('partner wallet hydrates without a client/server date mismatch', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 375, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  });
  await page.goto('/partner/wallet');
  await expect(page.getByRole('heading', { name: 'Available to spend' })).toBeVisible();
  expect(errors.filter((message) => message.includes('Minified React error #418'))).toEqual([]);
});

test('live partner wallet loads statements and submits top-ups through the API', async ({
  page,
}) => {
  let ledgerRequests = 0;
  let submittedBody = '';
  let submittedContentType = '';
  const requests = [
    {
      id: 'topup-existing',
      amountPaise: 500_000,
      paymentDate: '2026-11-27',
      reference: 'BANK-901',
      status: 'approved',
      rejectionReason: null,
      proof: { contentType: 'image/png', sizeBytes: 32 },
      createdAt: '2026-11-27T10:00:00.000Z',
    },
  ];

  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'http');
  });
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      contentType: 'application/json',
      json: {
        user: {
          name: 'Riya Kapoor',
          permissions: ['wallet.read', 'wallet.topup_request'],
          partner: {
            id: 'partner-riya',
            tier: 'distributor',
            status: 'active',
            businessName: 'Kapoor Business Services',
          },
        },
      },
    }),
  );
  await page.route('**/api/v1/partner/wallet', (route) =>
    route.fulfill({
      contentType: 'application/json',
      json: {
        wallet: {
          _id: 'wallet-riya',
          partnerId: 'partner-riya',
          balancePaise: 185_000,
          heldPaise: 25_000,
          currency: 'INR',
          status: 'active',
        },
      },
    }),
  );
  await page.route('**/api/v1/partner/wallet/topups', async (route) => {
    if (route.request().method() === 'POST') {
      submittedBody = route.request().postData() ?? '';
      submittedContentType = route.request().headers()['content-type'] ?? '';
      requests.unshift({
        id: 'topup-new',
        amountPaise: 1234,
        paymentDate: '2026-11-28',
        reference: 'NEW-REF',
        status: 'pending',
        rejectionReason: null,
        proof: { contentType: 'image/png', sizeBytes: 32 },
        createdAt: '2026-11-28T10:00:00.000Z',
      });
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        json: { accepted: true },
      });
      return;
    }
    await route.fulfill({
      contentType: 'application/json',
      json: { items: requests, total: requests.length, page: 1, pageSize: 100 },
    });
  });
  await page.route('**/api/v1/partner/wallet/ledger**', async (route) => {
    ledgerRequests += 1;
    await route.fulfill({
      contentType: 'application/json',
      json: {
        items: [
          {
            id: 'ledger-1',
            createdAt: '2026-11-27T10:00:00.000Z',
            type: 'credit',
            description: 'Opening credit',
            amountPaise: 185000,
            balanceAfterPaise: 185000,
            referenceId: 'topup-1',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 25,
      },
    });
  });

  await page.goto('/partner/wallet');
  await expect(page.getByRole('heading', { name: 'Available to spend' })).toBeVisible();
  await expect(page.getByRole('strong').filter({ hasText: '₹1,850.00' })).toBeVisible();
  await expect(page.getByRole('strong').filter({ hasText: '₹250.00' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'BANK-901' })).toContainText('approved');
  await expect.poll(() => ledgerRequests).toBeGreaterThan(0);

  await page.getByLabel('Amount (₹)').fill('12.34');
  await page.getByLabel('Fresh 2FA code').fill('123456');
  await page.getByLabel('Payment date').fill('2026-11-28');
  await page.getByLabel('Bank reference').fill('NEW-REF');
  await page.getByLabel('Payment proof (PDF, JPEG or PNG; up to 10 MB)').setInputFiles({
    name: 'payment.png',
    mimeType: 'image/png',
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  });
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(
    page.locator('main [role="status"]').filter({ hasText: 'Top-up request sent' }),
  ).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'NEW-REF' })).toContainText('pending');
  expect(submittedContentType).toContain('multipart/form-data');
  expect(submittedBody).toContain('1234');
  expect(submittedBody).toContain('123456');
  expect(submittedBody).toContain('NEW-REF');
  expect(submittedBody).toContain('payment.png');
  expect(ledgerRequests).toBeGreaterThan(0);
});

test('live partner wallet reports API permission failures without showing demo balances', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'http');
  });
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ contentType: 'application/json', json: { user: { name: 'Riya Kapoor' } } }),
  );
  await page.route('**/api/v1/partner/wallet', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      json: { message: 'Wallet access is not permitted.' },
    }),
  );
  await page.route('**/api/v1/partner/wallet/topups', (route) =>
    route.fulfill({
      contentType: 'application/json',
      json: { items: [], total: 0, page: 1, pageSize: 100 },
    }),
  );
  await page.route('**/api/v1/partner/wallet/ledger**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      json: { items: [], total: 0, page: 1, pageSize: 25 },
    }),
  );

  await page.goto('/partner/wallet');
  await expect(page.locator('main [role="alert"]')).toContainText(
    'Wallet access is not permitted.',
  );
  await expect(page.getByRole('heading', { name: 'Available to spend' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('₹1,850.00');
});

test('live partner wallet shows empty history and top-up API errors without demo fallback', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'http');
  });
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ contentType: 'application/json', json: { user: { name: 'Riya Kapoor' } } }),
  );
  await page.route('**/api/v1/partner/wallet', (route) =>
    route.fulfill({
      contentType: 'application/json',
      json: {
        wallet: { _id: 'wallet-riya', partnerId: 'partner-riya', balancePaise: 0, heldPaise: 0 },
      },
    }),
  );
  await page.route('**/api/v1/partner/wallet/topups', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 409,
          contentType: 'application/json',
          json: { message: 'This reference was already submitted.' },
        })
      : route.fulfill({
          contentType: 'application/json',
          json: { items: [], total: 0, page: 1, pageSize: 100 },
        }),
  );

  await page.goto('/partner/wallet');
  await expect(
    page.getByText('No top-up requests yet. Submitted requests appear here for review.'),
  ).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'BANK-901' })).toHaveCount(0);
  await page.getByLabel('Amount (₹)').fill('12.34');
  await page.getByLabel('Fresh 2FA code').fill('123456');
  await page.getByLabel('Payment date').fill('2026-11-28');
  await page.getByLabel('Bank reference').fill('REUSED-REF');
  await page.getByLabel('Payment proof (PDF, JPEG or PNG; up to 10 MB)').setInputFiles({
    name: 'payment.png',
    mimeType: 'image/png',
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  });
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.locator('main [role="alert"]')).toContainText(
    'This reference was already submitted.',
  );
  await expect(page.locator('main')).not.toContainText('Top-up request sent');
});

test('demo partner wallet retains its sample statement', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000002');
  });
  await page.goto('/partner/wallet');
  await expect(page.getByRole('heading', { name: 'Wallet statement' })).toBeVisible();
  await expect(
    page.getByRole('table').getByRole('columnheader', { name: 'description' }),
  ).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'statement is currently unavailable' }),
  ).toHaveCount(0);
});
