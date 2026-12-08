// playwright.local.config.ts
// Separate Playwright config for local security E2E tests against local Supabase.
// Run with: npm run test:e2e:local

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e/security',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // Sequential for DB state predictability
  workers: 1,
  retries: 0,
  reporter: [['html', { open: 'never' }], ['list']],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
  webServer: {
    // `npm run dev` binds --hostname localhost, which resolves to ::1 only —
    // 127.0.0.1 is refused, so probing the IPv4 literal here never succeeds.
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
