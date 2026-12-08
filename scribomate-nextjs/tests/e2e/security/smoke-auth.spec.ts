// tests/e2e/security/smoke-auth.spec.ts
// Smoke tests: verify all 3 seed users can authenticate and anonymous access works.

import { test, expect } from '../fixtures/local-auth.fixture';
import { test as publicTest, expect as publicExpect } from '@playwright/test';
import { countLocalDB, queryLocalDB } from '../helpers/db-helper';

// ---------------------------------------------------------------------------
// Authenticated Users
// ---------------------------------------------------------------------------
test.describe('Smoke: Authenticated Users', () => {
  test('admin can log in and sees avatar', async ({ adminPage }) => {
    await adminPage.goto('/');
    await adminPage.waitForLoadState('networkidle');
    await expect(
      adminPage.locator('[data-testid="user-avatar"]').first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      adminPage.locator('[data-testid="login-button"]').first(),
    ).not.toBeVisible();
  });

  test('approved user can log in and sees avatar', async ({ approvedPage }) => {
    await approvedPage.goto('/');
    await approvedPage.waitForLoadState('networkidle');
    await expect(
      approvedPage.locator('[data-testid="user-avatar"]').first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('pending user can log in and sees avatar', async ({ pendingPage }) => {
    await pendingPage.goto('/');
    await pendingPage.waitForLoadState('networkidle');
    await expect(
      pendingPage.locator('[data-testid="user-avatar"]').first(),
    ).toBeVisible({ timeout: 15_000 });
  });
});

// ---------------------------------------------------------------------------
// Anonymous Access
// ---------------------------------------------------------------------------
publicTest.describe('Smoke: Anonymous Access', () => {
  // No baseURL override: the dev server binds to `localhost`, so pinning this
  // block to 127.0.0.1 made every request here connection-refused.

  publicTest('anonymous user can see home page', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Should see login button, not avatar
    await publicExpect(
      page.locator('[data-testid="login-button"]').first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  publicTest(
    'anonymous user is blocked from book-creator',
    async ({ page }) => {
      await page.goto('/book-creator');
      await page.waitForLoadState('networkidle');

      // Assert the destination, not a phrase — same reasoning as
      // anonymous-access.spec.ts: the proxy bounces anonymous visitors off the
      // route before it renders, and the phrases this used to match were
      // English while the app serves German only.
      const url = new URL(page.url());
      publicExpect(
        url.pathname,
        'anonymous visitor stayed on /book-creator',
      ).not.toBe('/book-creator');
    },
  );
});

// ---------------------------------------------------------------------------
// Seed Data Verification (DB Helper)
// ---------------------------------------------------------------------------
publicTest.describe('Smoke: Seed Data Verification', () => {
  publicTest('3 E2E seed users exist in local DB', () => {
    const count = countLocalDB(
      'user_profiles',
      "email LIKE 'e2e-%@scribomate.test'",
    );
    publicExpect(count).toBe(3);
  });

  publicTest('admin user has correct role and status', () => {
    const rows = queryLocalDB<{ role: string; account_status: string }>(
      "SELECT role, account_status FROM user_profiles WHERE email = 'e2e-admin@scribomate.test'",
    );
    publicExpect(rows.length).toBe(1);
    publicExpect(rows[0]).toEqual({
      role: 'admin',
      account_status: 'approved',
    });
  });

  publicTest('approved user has correct role and status', () => {
    const rows = queryLocalDB<{ role: string; account_status: string }>(
      "SELECT role, account_status FROM user_profiles WHERE email = 'e2e-approved@scribomate.test'",
    );
    publicExpect(rows.length).toBe(1);
    publicExpect(rows[0]).toEqual({
      role: 'user',
      account_status: 'approved',
    });
  });

  publicTest('pending user has correct role and status', () => {
    const rows = queryLocalDB<{ role: string; account_status: string }>(
      "SELECT role, account_status FROM user_profiles WHERE email = 'e2e-pending@scribomate.test'",
    );
    publicExpect(rows.length).toBe(1);
    publicExpect(rows[0]).toEqual({
      role: 'user',
      account_status: 'pending',
    });
  });

  publicTest('E2E users have quota balances', () => {
    const count = countLocalDB(
      'bill_quota_balances',
      "user_id IN ('e2e00000-0000-4000-a000-000000000001','e2e00000-0000-4000-a000-000000000002','e2e00000-0000-4000-a000-000000000003')",
    );
    publicExpect(count).toBe(3);
  });

  publicTest('E2E test books exist', () => {
    const count = countLocalDB(
      'cnt_books',
      "user_id IN ('e2e00000-0000-4000-a000-000000000001','e2e00000-0000-4000-a000-000000000002')",
    );
    publicExpect(count).toBe(2);
  });
});
