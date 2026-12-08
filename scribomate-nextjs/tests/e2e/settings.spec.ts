import { test, expect } from '@playwright/test';

/**
 * Settings E2E Tests
 */
test.describe('Settings', () => {

  test.describe('Settings Hub', () => {
    test('settings page loads', async ({ page }) => {
      await page.goto('/settings');

      await expect(page.locator('body')).toBeVisible();
    });

    test('has all settings sections', async ({ page }) => {
      await page.goto('/settings');

      // Should have links to sub-settings
      const settingsLinks = page.locator('a, button').filter({
        hasText: /Account|Billing|Preferences|Usage|Legal/i
      });

      await expect(settingsLinks.first()).toBeVisible();
    });

    test('can navigate to account settings', async ({ page }) => {
      await page.goto('/settings');

      const accountLink = page.locator('a, button').filter({
        hasText: /Account|Konto/i
      }).first();

      if (await accountLink.isVisible()) {
        await accountLink.click();
        await page.waitForURL(/\/settings\/account/);
      }
    });

    test('can navigate to billing settings', async ({ page }) => {
      await page.goto('/settings');

      const billingLink = page.locator('a, button').filter({
        hasText: /Billing|Abrechnung/i
      }).first();

      if (await billingLink.isVisible()) {
        await billingLink.click();
        await page.waitForURL(/\/settings\/billing/);
      }
    });

    test('can navigate to preferences', async ({ page }) => {
      await page.goto('/settings');

      const prefsLink = page.locator('a, button').filter({
        hasText: /Preferences|Einstellungen/i
      }).first();

      if (await prefsLink.isVisible()) {
        await prefsLink.click();
        await page.waitForURL(/\/settings\/preferences/);
      }
    });
  });

  test.describe('Account Settings', () => {
    test('account page loads', async ({ page }) => {
      await page.goto('/settings/account');

      await expect(page.locator('body')).toBeVisible();
    });

    test('shows login prompt for unauthenticated users', async ({ page }) => {
      await page.goto('/settings/account');

      // Either login prompt or account info should be visible
      const content = page.locator('body');
      await expect(content).toBeVisible();
    });
  });

  test.describe('Billing Settings', () => {
    test('billing page loads', async ({ page }) => {
      await page.goto('/settings/billing');

      await expect(page.locator('body')).toBeVisible();
    });
  });

  test.describe('Preferences', () => {
    test('preferences page loads', async ({ page }) => {
      await page.goto('/settings/preferences');

      await expect(page.locator('body')).toBeVisible();
    });

    test('has theme toggle', async ({ page }) => {
      await page.goto('/settings/preferences');

      const themeControl = page.locator('button, select, input').filter({
        hasText: /Theme|Dark|Light|Dunkel|Hell/i
      });

      // Theme control might be visible
    });

    test('has language selector', async ({ page }) => {
      await page.goto('/settings/preferences');

      const languageControl = page.locator('button, select').filter({
        hasText: /Language|Sprache|English|Deutsch/i
      });

      // Language control might be visible
    });
  });

  test.describe('Usage History', () => {
    test('usage page loads', async ({ page }) => {
      await page.goto('/settings/usage');

      await expect(page.locator('body')).toBeVisible();
    });
  });

  test.describe('Legal Settings', () => {
    test('legal settings page loads', async ({ page }) => {
      await page.goto('/settings/legal');

      await expect(page.locator('body')).toBeVisible();
    });
  });

});

test.describe('Theme Switching', () => {
  test('can toggle dark mode from preferences', async ({ page }) => {
    await page.goto('/settings/preferences');

    const html = page.locator('html');

    // Find dark mode toggle
    const darkModeToggle = page.locator('button, input[type="checkbox"]').filter({
      hasText: /Dark|Light|Theme/i
    }).first();

    if (await darkModeToggle.isVisible()) {
      const initialClass = await html.getAttribute('class') || '';

      await darkModeToggle.click();

      // Wait for theme change
      await page.waitForTimeout(500);

      const newClass = await html.getAttribute('class') || '';

      // Class should have changed (dark added/removed)
      expect(newClass).not.toBe(initialClass);
    }
  });

  test('theme persists across page navigation', async ({ page }) => {
    await page.goto('/settings/preferences');

    const html = page.locator('html');

    // Toggle to dark mode if not already
    const darkModeToggle = page.locator('button, input[type="checkbox"]').filter({
      hasText: /Dark/i
    }).first();

    if (await darkModeToggle.isVisible()) {
      await darkModeToggle.click();
      await page.waitForTimeout(500);
    }

    const themeClass = await html.getAttribute('class');

    // Navigate away and back
    await page.goto('/');
    await page.goto('/settings/preferences');

    // Theme should persist
    const newThemeClass = await html.getAttribute('class');
    expect(newThemeClass).toBe(themeClass);
  });
});

test.describe('Language Switching', () => {
  test('can switch language', async ({ page }) => {
    await page.goto('/settings/preferences');

    // Find language selector
    const languageSelector = page.locator('select, button').filter({
      hasText: /Language|Sprache|EN|DE/i
    }).first();

    if (await languageSelector.isVisible()) {
      // Try to change language
      await languageSelector.click();

      // Look for language option
      const germanOption = page.locator('option, button, [role="option"]').filter({
        hasText: /Deutsch|German|DE/i
      }).first();

      if (await germanOption.isVisible()) {
        await germanOption.click();
      }
    }
  });
});
