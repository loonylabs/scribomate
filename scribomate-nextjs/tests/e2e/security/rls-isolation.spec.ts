// tests/e2e/security/rls-isolation.spec.ts
// RLS (Row Level Security) UI isolation tests.
// API tests migrated to tests/security/rls-isolation.test.ts (Vitest).

import { test, expect } from '../fixtures/local-auth.fixture';

// ---------------------------------------------------------------------------
// UI Isolation: Dashboard → "View all" → BookManagementDialog
// ---------------------------------------------------------------------------
test.describe('RLS: Book Isolation in UI', () => {
  test('admin sees own book in dialog, not approved user book', async ({ adminPage }) => {
    await adminPage.goto('/dashboard');
    await adminPage.waitForLoadState('networkidle');

    // Opens BookManagementDialog. The label is `atelier.footer.library` —
    // renamed from "View all" at some point, which left this click waiting for
    // a button that no longer exists until the test timed out.
    await adminPage
      .locator('button:has-text("Library"), button:has-text("Bibliothek")')
      .first()
      .click();

    // Wait for dialog to show books (loaded from API)
    await expect(adminPage.getByText('Admin Test Book')).toBeVisible({ timeout: 15_000 });
    // Admin should NOT see approved user's book in the dialog
    await expect(adminPage.getByText('Approved User Test Book')).not.toBeVisible();
  });

  test('approved user sees own book in dialog, not admin book', async ({ approvedPage }) => {
    await approvedPage.goto('/dashboard');
    await approvedPage.waitForLoadState('networkidle');

    await approvedPage
      .locator('button:has-text("Library"), button:has-text("Bibliothek")')
      .first()
      .click();

    // Wait for dialog to show books
    await expect(approvedPage.getByText('Approved User Test Book')).toBeVisible({ timeout: 15_000 });
    // Should NOT see admin's book
    await expect(approvedPage.getByText('Admin Test Book')).not.toBeVisible();
  });
});
