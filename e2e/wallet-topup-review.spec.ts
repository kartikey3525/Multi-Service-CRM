import { expect, test } from '@playwright/test';

test('admin wallet review stays within a tablet viewport', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  });
  await page.goto('/admin/wallet-requests');
  await expect(page.getByRole('heading', { name: 'Top-up review queue' })).toBeVisible();
  const overflow = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: innerWidth,
    elements: [...document.querySelectorAll('body *')]
      .map((element) => ({
        tag: element.tagName,
        className: typeof element.className === 'string' ? element.className : '',
        text: element.textContent?.trim().slice(0, 48),
        right: Math.round(element.getBoundingClientRect().right),
      }))
      .filter((element) => element.right > innerWidth + 1)
      .slice(-8),
  }));
  expect(overflow.documentWidth, JSON.stringify(overflow)).toBeLessThanOrEqual(
    overflow.viewportWidth,
  );
});

test('finance filters the top-up queue, reviews request history, and confirms approval', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
    localStorage.setItem('franchise-crm-demo-user', '64a100000000000000000001');
  });

  await page.goto('/admin/wallet/topups');
  await expect(page.getByRole('heading', { name: 'Top-up review queue' })).toBeVisible();

  await page.getByLabel('Filter top-ups').selectOption('approved');
  await expect(page.getByRole('row').filter({ hasText: 'BANK-904' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'BANK-901' })).toHaveCount(0);
  await page.getByLabel('Filter top-ups').selectOption('all');

  const requestRow = page.getByRole('row').filter({ hasText: 'BANK-901' });
  await requestRow.getByRole('button', { name: 'Review details' }).click();
  const detail = page.getByRole('complementary', { name: 'Top-up request details' });
  await expect(detail.getByRole('heading', { name: 'BANK-901' })).toBeVisible();
  await expect(detail.getByText('Kapoor Business Services')).toBeVisible();
  await expect(detail.getByText('Request submitted', { exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Download private proof' })).toHaveCount(0);

  await detail.getByRole('button', { name: 'Approve top-up' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Confirm top-up approval' });
  await expect(confirmation).toContainText('₹5,000.00');
  await confirmation.getByRole('button', { name: 'Confirm approval' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Top-up approved' })).toBeVisible();
  await expect(requestRow.getByText('approved')).toBeVisible();
});
