import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  webServer: {
    command:
      'pnpm --filter @franchise-crm/shared build && pnpm --filter @franchise-crm/web build && mkdir -p apps/web/.next/standalone/apps/web/.next/static apps/web/.next/standalone/apps/web/public && cp -R apps/web/.next/static/. apps/web/.next/standalone/apps/web/.next/static/ && cp -R apps/web/public/. apps/web/.next/standalone/apps/web/public/ && PORT=3100 VITE_API_MODE=mock node apps/web/.next/standalone/apps/web/server.js',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: false,
    timeout: 180_000,
  },
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:3100',
    ignoreHTTPSErrors: true,
  },
});
