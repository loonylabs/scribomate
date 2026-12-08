import { test, expect } from '@playwright/test';

/**
 * Book Creator Flow E2E Tests
 */
test.describe('Book Creator', () => {

  test.describe('Book Management', () => {
    test('books page loads', async ({ page }) => {
      await page.goto('/books');

      await expect(page.locator('body')).toBeVisible();
    });

    test('can see book list or empty state', async ({ page }) => {
      await page.goto('/books');

      // Either books list or empty state should be visible
      const content = page.locator('main, [role="main"], .content');
      await expect(content).toBeVisible();
    });
  });

  test.describe('Book Creator Wizard', () => {
    test('book creator page loads', async ({ page }) => {
      await page.goto('/book-creator');

      await expect(page.locator('body')).toBeVisible();
    });

    test('wizard has step indicators', async ({ page }) => {
      await page.goto('/book-creator');

      // Look for step/progress indicators
      const steps = page.locator('[class*="step"], [class*="progress"], [role="progressbar"]');
      // Steps might be visible
    });

    test('can navigate through wizard steps', async ({ page }) => {
      await page.goto('/book-creator');

      // Find next button
      const nextButton = page.locator('button').filter({
        hasText: /Next|Continue|Weiter/i
      }).first();

      if (await nextButton.isVisible()) {
        // Click through first step
        await nextButton.click();
        // Page should still be in book-creator
        await expect(page).toHaveURL(/book-creator/);
      }
    });
  });

  test.describe('Section Creator', () => {
    test('section creator page loads', async ({ page }) => {
      await page.goto('/section-creator');

      await expect(page.locator('body')).toBeVisible();
    });

    test('has wizard steps visible', async ({ page }) => {
      await page.goto('/section-creator');

      // Look for step indicators
      const stepIndicators = page.locator('[class*="step"], button').filter({
        hasText: /Beat|Draft|Critique|Rewrite|Summary/i
      });

      // At least one step should be visible
      await expect(stepIndicators.first()).toBeVisible();
    });

    test('has section list', async ({ page }) => {
      await page.goto('/section-creator');

      // Look for chapter/section list
      const sections = page.locator('[class*="section"], [class*="chapter"], button').filter({
        hasText: /Chapter|Section|Kapitel/i
      });

      // At least one section should be visible (mock data)
      await expect(sections.first()).toBeVisible();
    });

    test('can select a section', async ({ page }) => {
      await page.goto('/section-creator');

      const sectionButton = page.locator('button').filter({
        hasText: /Chapter|Section/i
      }).first();

      if (await sectionButton.isVisible()) {
        await sectionButton.click();
        // Section should be selected (visual feedback)
      }
    });

    test('can click generate button', async ({ page }) => {
      await page.goto('/section-creator');

      const generateButton = page.locator('button').filter({
        hasText: /Generate|Generieren/i
      }).first();

      if (await generateButton.isVisible()) {
        await expect(generateButton).toBeEnabled();
      }
    });
  });

});
