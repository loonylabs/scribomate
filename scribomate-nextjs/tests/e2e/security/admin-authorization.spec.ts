// tests/e2e/security/admin-authorization.spec.ts
// Admin UI page access tests: AdminGuard verification.
// API tests migrated to tests/security/admin-authorization.test.ts (Vitest).

import { test, expect } from '../fixtures/local-auth.fixture';

// All admin pages to test (parametrized loop)
const ADMIN_PAGES = [
  '/admin',
  '/admin/coupons',
  '/admin/partners',
  '/admin/payouts',
  '/admin/commissions',
  '/admin/cms',
];

// ---------------------------------------------------------------------------
// Admin: Can access all admin pages
// ---------------------------------------------------------------------------
test.describe('Admin UI: Admin Can Access Pages', () => {
  for (const path of ADMIN_PAGES) {
    test(`admin can access ${path}`, async ({ adminPage }) => {
      await adminPage.goto(path);
      await adminPage.waitForLoadState('networkidle');

      // Should NOT see access denied
      const accessDenied = await adminPage
        .getByText(/access denied/i)
        .isVisible({ timeout: 3_000 })
        .catch(() => false);

      expect(accessDenied).toBe(false);
    });
  }
});

// ---------------------------------------------------------------------------
// Approved User: Sees "Access Denied" on all admin pages
// ---------------------------------------------------------------------------
test.describe('Admin UI: Approved User Sees Access Denied', () => {
  for (const path of ADMIN_PAGES) {
    test(`approved user sees Access Denied on ${path}`, async ({ approvedPage }) => {
      await approvedPage.goto(path);
      await approvedPage.waitForLoadState('networkidle');

      // AdminGuard shows "Access Denied" for non-admin users
      const accessDenied = await approvedPage
        .getByText(/access denied/i)
        .isVisible({ timeout: 10_000 })
        .catch(() => false);

      expect(accessDenied).toBe(true);
    });
  }
});
