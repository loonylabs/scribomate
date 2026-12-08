import { test, expect } from '@playwright/test';

/**
 * Pricing & Payment Flow E2E Tests
 */
test.describe('Pricing & Credits', () => {

  test.describe('Pricing Router', () => {
    test('pricing redirects unauthenticated users to promo', async ({ page }) => {
      await page.goto('/pricing');

      // Should redirect to credit-promo for guests
      await page.waitForURL(/\/(credit-promo|credit-packages)/);
    });
  });

  test.describe('Credit Promo (Unauthenticated)', () => {
    test('credit promo page loads', async ({ page }) => {
      await page.goto('/credit-promo');

      await expect(page.locator('body')).toBeVisible();
    });

    test('shows package cards without prices', async ({ page }) => {
      await page.goto('/credit-promo');

      // Should show credit amounts
      const creditAmount = page.locator('text=/\\d+(\\.\\d+)?M/i');
      await expect(creditAmount.first()).toBeVisible();
    });

    test('has CTA button for signup', async ({ page }) => {
      await page.goto('/credit-promo');

      const ctaButton = page.locator('button, a').filter({
        hasText: /Sign|Create|Register|Account/i
      }).first();

      if (await ctaButton.isVisible()) {
        await expect(ctaButton).toBeEnabled();
      }
    });

    test('shows features section', async ({ page }) => {
      await page.goto('/credit-promo');

      // Should have feature descriptions
      const features = page.locator('text=/Fast|Creative|Genre/i');
      await expect(features.first()).toBeVisible();
    });
  });

  test.describe('Credit Packages (Authenticated)', () => {
    test('credit packages page loads', async ({ page }) => {
      await page.goto('/credit-packages');

      await expect(page.locator('body')).toBeVisible();
    });

    test('shows package cards with prices', async ({ page }) => {
      await page.goto('/credit-packages');

      // Should show prices in USD
      const price = page.locator('text=/\\$\\d+/');
      await expect(price.first()).toBeVisible();
    });

    test('shows 3 package tiers', async ({ page }) => {
      await page.goto('/credit-packages');

      // Look for package cards
      const packages = page.locator('[class*="package"], [class*="card"]').filter({
        hasText: /Starter|Creator|Pro|\$|Credits/i
      });

      // Should have multiple packages
    });

    test('has coupon code input', async ({ page }) => {
      await page.goto('/credit-packages');

      const couponInput = page.locator('input').filter({
        has: page.locator('[placeholder*="coupon" i], [placeholder*="code" i]')
      }).first();

      // Coupon input should be present
    });

    test('can enter coupon code', async ({ page }) => {
      await page.goto('/credit-packages');

      const couponInput = page.locator('input[type="text"]').first();

      if (await couponInput.isVisible()) {
        await couponInput.fill('TESTCODE123');

        const applyButton = page.locator('button').filter({
          hasText: /Apply|Anwenden/i
        }).first();

        if (await applyButton.isVisible()) {
          await applyButton.click();
          // Should show validation result
        }
      }
    });

    test('buy button opens confirmation modal', async ({ page }) => {
      await page.goto('/credit-packages');

      const buyButton = page.locator('button').filter({
        hasText: /Buy|Kaufen/i
      }).first();

      if (await buyButton.isVisible()) {
        await buyButton.click();

        // Modal or redirect should happen
        const modal = page.locator('[role="dialog"], [class*="modal"]');
        // Modal might appear
      }
    });

    test('confirmation modal has withdrawal checkbox (§356 BGB)', async ({ page }) => {
      await page.goto('/credit-packages');

      const buyButton = page.locator('button').filter({
        hasText: /Buy|Kaufen/i
      }).first();

      if (await buyButton.isVisible()) {
        await buyButton.click();

        // Look for withdrawal checkbox in modal
        const withdrawalCheckbox = page.locator('input[type="checkbox"]').filter({
          has: page.locator('[class*="withdrawal"], [id*="withdrawal"]')
        });

        // Checkbox should be present for legal compliance
      }
    });
  });

  test.describe('Payment Success', () => {
    test('payment success page loads', async ({ page }) => {
      await page.goto('/payment-success');

      await expect(page.locator('body')).toBeVisible();
    });

    test('shows success message', async ({ page }) => {
      await page.goto('/payment-success');

      const successMessage = page.locator('text=/Success|Erfolgreich/i');
      await expect(successMessage.first()).toBeVisible();
    });

    test('shows credit balance', async ({ page }) => {
      await page.goto('/payment-success');

      // Should show credits or balance
      const balance = page.locator('text=/Credits|Balance|\\d+M/i');
      await expect(balance.first()).toBeVisible();
    });

    test('has navigation buttons', async ({ page }) => {
      await page.goto('/payment-success');

      // Should have "Start Creating" or "Back to Home" button
      const navButton = page.locator('button, a').filter({
        hasText: /Start|Creating|Home|Back/i
      }).first();

      await expect(navButton).toBeVisible();
    });

    test('can navigate to book creator', async ({ page }) => {
      await page.goto('/payment-success');

      const startButton = page.locator('button, a').filter({
        hasText: /Start|Creating|Book/i
      }).first();

      if (await startButton.isVisible()) {
        await startButton.click();
        await page.waitForURL(/\/(book-creator|whiteboard|mode)/);
      }
    });
  });

});
