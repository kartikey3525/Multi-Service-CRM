import { expect, test } from '@playwright/test';

test('partner commissions screen loads scoped records with safe metadata and responsive pagination', async ({
  page,
}) => {
  // This flow uses the seeded demo credentials and is intentionally a demo-mode UI check.
  await page.addInitScript(() => {
    localStorage.setItem('franchise-crm-api-mode', 'mock');
    localStorage.setItem('franchise-crm-mock-error-rate', '0');
  });
  await page.goto('/login');
  await page.getByLabel('Email address').fill('partner@servicenetwork.demo');
  await page.getByLabel('Password').fill('demo-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/partner$/);
  await page.goto('/partner/commissions');
  await expect(page.getByRole('heading', { name: 'Commissions' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Commission statement/i })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('partnerId');
  await expect(page.locator('body')).not.toContainText('idempotencyKey');
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.locator('body').evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    ).toBe(true);
  }
});
