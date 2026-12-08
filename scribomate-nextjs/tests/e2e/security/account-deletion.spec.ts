// tests/e2e/security/account-deletion.spec.ts
// GDPR Art. 17: Account deletion UI flow test.
// API tests migrated to tests/security/account-deletion.test.ts (Vitest).

import { test as base, expect } from '@playwright/test';
import { createTempUser } from './helpers/temp-user.helper';
import { countLocalDB } from '../helpers/db-helper';

const test = base.extend({});
// Paths are relative so playwright.config's baseURL applies; the dev server
// binds to `localhost`, so a hardcoded 127.0.0.1 is refused.

test.describe('GDPR Art. 17: Account Deletion UI', () => {
  test.setTimeout(120_000);

  test('account deletion via UI flow works end-to-end', async ({ browser }) => {
    const email = `ui-delete-${Date.now()}@scribomate.test`;
    const tempUser = await createTempUser(browser, email);
    const userId = tempUser.id;

    try {
      // Navigate to Settings → Account
      await tempUser.page.goto('/settings/account');
      await tempUser.page.waitForLoadState('networkidle');

      // Click "Delete Account" button
      const deleteButton = tempUser.page.getByRole('button', {
        name: /delete account|konto löschen/i,
      });
      await expect(deleteButton).toBeVisible({ timeout: 10_000 });
      await deleteButton.click();

      // Confirm in the destructive confirmation dialog
      const confirmButton = tempUser.page.getByRole('button', {
        name: /confirm|bestätigen/i,
      });
      await expect(confirmButton).toBeVisible({ timeout: 5_000 });
      await confirmButton.click();

      // Wait for redirect to home page
      await tempUser.page.waitForURL('**/', { timeout: 30_000 });

      // DB verification: user data is GONE
      expect(countLocalDB('user_profiles', `id = '${userId}'`)).toBe(0);
      expect(countLocalDB('auth.users', `id = '${userId}'`)).toBe(0);
    } finally {
      await tempUser.cleanup();
    }
  });
});
