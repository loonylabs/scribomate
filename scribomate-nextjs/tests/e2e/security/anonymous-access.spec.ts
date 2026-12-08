// tests/e2e/security/anonymous-access.spec.ts
// Anonymous user access tests: public pages work, protected pages block.

import { test as publicTest, expect } from '@playwright/test';

// No hardcoded host: the dev server binds to `localhost` (see the --hostname
// flag in package.json), so 'http://127.0.0.1:3000' is refused outright.
// Relative paths let playwright.config's baseURL decide, which keeps this file
// working whichever host it points at.

// ---------------------------------------------------------------------------
// Public Pages: Anonymous can access
// ---------------------------------------------------------------------------
publicTest.describe('Anonymous: Public Pages Accessible', () => {
  const PUBLIC_PAGES = [
    { path: '/', description: 'home page' },
    { path: '/login', description: 'login page' },
  ];

  for (const page of PUBLIC_PAGES) {
    publicTest(`can access ${page.description} (${page.path})`, async ({ page: browserPage }) => {
      const response = await browserPage.goto(page.path);
      expect(response?.status()).toBeLessThan(400);
    });
  }
});

// ---------------------------------------------------------------------------
// Protected Pages: Anonymous blocked (BetaGuard → Login Required)
// ---------------------------------------------------------------------------
publicTest.describe('Anonymous: Protected Pages Blocked', () => {
  const PROTECTED_PAGES = [
    '/section-creator',
    // '/story-spark' removed: the route was deleted in May 2026, so this case
    // was asserting a login screen against a 404 page.
    '/mode-type-selection',
  ];

  for (const path of PROTECTED_PAGES) {
    publicTest(`blocked from ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');

      // Assert the destination, not a phrase. The proxy bounces anonymous
      // visitors to `/?login=true&returnUrl=…` before any page renders, so
      // what matters is that they did not stay on the protected route.
      // Matching on text failed here for a duller reason than it looked:
      // the strings were English and the app defaults to German.
      // Only the destination is asserted. The `login`/`returnUrl` params the
      // proxy adds do not survive on the client — the login dialog consumes
      // and clears them — so asserting on them would test the cleanup, not
      // the protection.
      const url = new URL(page.url());
      expect(url.pathname, `anonymous visitor stayed on ${path}`).not.toBe(path);
    });
  }
});

// ---------------------------------------------------------------------------
// Channels: Public access (no auth required)
// ---------------------------------------------------------------------------
publicTest.describe('Anonymous: Channels Access', () => {
  publicTest('can access /channels without auth', async ({ page }) => {
    const response = await page.goto('/channels');
    expect(response?.status()).toBeLessThan(400);

    await page.waitForLoadState('networkidle');

    // Should NOT see login required screen
    const loginRequired = await page
      .getByText(/login required/i)
      .isVisible({ timeout: 3_000 })
      .catch(() => false);

    expect(loginRequired).toBe(false);
  });
});
