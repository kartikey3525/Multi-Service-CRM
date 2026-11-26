import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  webServer: {
    command:
      'pnpm --filter @franchise-crm/shared build && pnpm --filter @franchise-crm/web build && PORT=3100 pnpm --filter @franchise-crm/web start',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: false,
    timeout: 180_000,
  },
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:3100',
    ignoreHTTPSErrors: true,
  },
});
