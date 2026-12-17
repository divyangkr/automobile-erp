import { defineConfig } from '@playwright/test';

/**
 * Browser tests for the web app (npm run test:ui). They run against their own API (port 4100) with fresh copies of
 * the seed data and their own web build (port 3100, built into apps/web/.next-e2e), so they never touch the data or
 * build used by `npm run dev` / `npm start`.
 *
 * Files run in name order on one worker, against one API: 01-auth … 06-finance. Each file
 * also passes on its own (`npm run test:ui -- e2e/04-sales.spec.ts`), because the seed data is fresh on every run.
 *
 * Uses the installed Microsoft Edge (channel "msedge"), so no browser download is needed.
 */
const API_PORT = 4100;
const WEB_PORT = 3100;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: 'msedge',
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node e2e/start-api.mjs',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { PORT: String(API_PORT), CORS_ORIGIN: `http://localhost:${WEB_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npm run build --workspace @erp/web && npm exec --workspace @erp/web -- next start --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      env: { NEXT_DIST_DIR: '.next-e2e', NEXT_PUBLIC_API_BASE_URL: `http://localhost:${API_PORT}/api` },
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
