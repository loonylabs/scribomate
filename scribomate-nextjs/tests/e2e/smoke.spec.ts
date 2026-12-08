import { test, expect } from '@playwright/test';

/**
 * Smoke tests - Basic sanity checks for the application
 */
test.describe('Smoke Tests', () => {

  test('homepage loads correctly', async ({ page }) => {
    await page.goto('/');

    // Check page title exists
    await expect(page).toHaveTitle(/Scribomate/i);

    // Check main heading is visible
    const heading = page.locator('h1');
    await expect(heading).toBeVisible();
  });

  test('mode-type-selection page loads', async ({ page }) => {
    await page.goto('/mode-type-selection');

    // Page should load without errors
    await expect(page.locator('body')).toBeVisible();
  });

  test('settings page loads', async ({ page }) => {
    await page.goto('/settings');

    // Page should load without errors
    await expect(page.locator('body')).toBeVisible();
  });

  test('pricing page redirects correctly', async ({ page }) => {
    await page.goto('/pricing');

    // Should redirect to credit-promo for unauthenticated users
    await page.waitForURL(/\/(credit-promo|credit-packages)/);
  });

  test('legal pages load', async ({ page }) => {
    // Imprint
    await page.goto('/legal/imprint');
    await expect(page.locator('h1')).toContainText(/Impressum|Imprint/i);

    // Privacy
    await page.goto('/legal/privacy');
    await expect(page.locator('h1')).toContainText(/Datenschutz|Privacy/i);

    // Terms
    await page.goto('/legal/terms');
    await expect(page.locator('h1')).toContainText(/AGB|Terms/i);
  });

  test('FAQ page loads correctly', async ({ page }) => {
    await page.goto('/faq');

    // Check heading is visible
    const heading = page.locator('h1');
    await expect(heading).toBeVisible();
    await expect(heading).toContainText(/FAQ|Häufig gestellte Fragen|Frequently Asked Questions/i);

    // Check that FAQ categories are visible
    const categories = page.locator('h2');
    await expect(categories.first()).toBeVisible();
  });

});

test.describe('Navigation', () => {

  test('can navigate from home to mode selection', async ({ page }) => {
    await page.goto('/');

    // Find and click a navigation element (SelectionCard)
    const card = page.locator('button, a').filter({ hasText: /Whiteboard|Book/i }).first();
    if (await card.isVisible()) {
      await card.click();
      // Should navigate away from home
      await expect(page).not.toHaveURL('/');
    }
  });

  test('footer links work', async ({ page }) => {
    await page.goto('/');

    // Check footer exists
    const footer = page.locator('footer');
    if (await footer.isVisible()) {
      // Check imprint link
      const imprintLink = footer.locator('a').filter({ hasText: /Impressum|Imprint/i });
      if (await imprintLink.isVisible()) {
        await imprintLink.click();
        await expect(page).toHaveURL(/\/legal\/imprint/);
      }
    }
  });

  test('footer FAQ link navigates to FAQ page', async ({ page }) => {
    await page.goto('/');

    // Check footer exists
    const footer = page.locator('footer');
    await expect(footer).toBeVisible();

    // Check FAQ link
    const faqLink = footer.locator('a').filter({ hasText: /FAQ/i });
    await expect(faqLink).toBeVisible();
    await faqLink.click();
    await expect(page).toHaveURL(/\/faq/);
  });

});

test.describe('Theme', () => {

  test('dark mode toggle works', async ({ page }) => {
    await page.goto('/settings');

    // Look for theme toggle
    const themeToggle = page.locator('button').filter({ hasText: /Dark|Light|Theme/i });
    if (await themeToggle.isVisible()) {
      // Get initial state
      const html = page.locator('html');
      const initialClass = await html.getAttribute('class');

      // Click toggle
      await themeToggle.click();

      // Class should change
      const newClass = await html.getAttribute('class');
      expect(newClass).not.toBe(initialClass);
    }
  });

});
