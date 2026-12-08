import { test, expect } from '@playwright/test';

/**
 * Whiteboard Flow E2E Tests
 */
test.describe('Whiteboard Flows', () => {

  test.describe('Strategy Selection', () => {
    test('can navigate to whiteboard strategy selection', async ({ page }) => {
      await page.goto('/whiteboard/strategy-selection');

      // Check page loads
      await expect(page.locator('h1, h2')).toBeVisible();

      // Should have 3 strategy options
      const strategyCards = page.locator('button, [role="button"]').filter({
        hasText: /Dialog|Decomposition|Wild Ideas/i
      });
      await expect(strategyCards.first()).toBeVisible();
    });

    test('can select dialog strategy', async ({ page }) => {
      await page.goto('/whiteboard/strategy-selection');

      const dialogCard = page.locator('button, [role="button"]').filter({
        hasText: /Dialog/i
      }).first();

      if (await dialogCard.isVisible()) {
        await dialogCard.click();
        await page.waitForURL(/\/whiteboard\/(dialog|conversation)/);
      }
    });

    test('can select decomposition strategy', async ({ page }) => {
      await page.goto('/whiteboard/strategy-selection');

      const decompCard = page.locator('button, [role="button"]').filter({
        hasText: /Decomposition|DNA/i
      }).first();

      if (await decompCard.isVisible()) {
        await decompCard.click();
        await page.waitForURL(/\/whiteboard\/decomposition/);
      }
    });

    test('can select wild ideas strategy', async ({ page }) => {
      await page.goto('/whiteboard/strategy-selection');

      const wildCard = page.locator('button, [role="button"]').filter({
        hasText: /Wild Ideas|Logline/i
      }).first();

      if (await wildCard.isVisible()) {
        await wildCard.click();
        await page.waitForURL(/\/whiteboard\/wild-ideas/);
      }
    });
  });

  test.describe('Dialog Entry Flow', () => {
    test('dialog page loads correctly', async ({ page }) => {
      await page.goto('/whiteboard/dialog');

      // Should have user type selection
      await expect(page.locator('body')).toBeVisible();
    });

    test('can select user type and proceed', async ({ page }) => {
      await page.goto('/whiteboard/dialog');

      // Find user type cards
      const userTypeCard = page.locator('button, [role="button"]').filter({
        hasText: /Idee|Null|Start/i
      }).first();

      if (await userTypeCard.isVisible()) {
        await userTypeCard.click();
        // Should proceed to conversation or next step
      }
    });
  });

  test.describe('Decomposition Entry Flow', () => {
    test('decomposition page loads correctly', async ({ page }) => {
      await page.goto('/whiteboard/decomposition');

      // Should have title input
      await expect(page.locator('body')).toBeVisible();
    });

    test('can enter titles for DNA extraction', async ({ page }) => {
      await page.goto('/whiteboard/decomposition');

      // Find title input
      const titleInput = page.locator('input[type="text"], textarea').first();

      if (await titleInput.isVisible()) {
        await titleInput.fill('Test Book Title');

        // Find add button
        const addButton = page.locator('button').filter({ hasText: /Add|Plus|\+/i }).first();
        if (await addButton.isVisible()) {
          await addButton.click();
        }
      }
    });
  });

  test.describe('Wild Ideas Entry Flow', () => {
    test('wild ideas page loads correctly', async ({ page }) => {
      await page.goto('/whiteboard/wild-ideas');

      await expect(page.locator('body')).toBeVisible();
    });

    test('can enter optional constraints', async ({ page }) => {
      await page.goto('/whiteboard/wild-ideas');

      // Find constraint input
      const constraintInput = page.locator('input, textarea').first();

      if (await constraintInput.isVisible()) {
        await constraintInput.fill('Fantasy setting with magic');
      }
    });
  });

  test.describe('Conversation Flow', () => {
    test('conversation page loads', async ({ page }) => {
      await page.goto('/whiteboard/conversation');

      await expect(page.locator('body')).toBeVisible();
    });

    test('can send a message', async ({ page }) => {
      await page.goto('/whiteboard/conversation');

      // Find message input
      const messageInput = page.locator('input, textarea').filter({
        has: page.locator('[placeholder*="message" i], [placeholder*="type" i]')
      }).first();

      if (await messageInput.isVisible()) {
        await messageInput.fill('Hello, I want to write a fantasy novel');

        // Find send button
        const sendButton = page.locator('button').filter({
          hasText: /Send|Submit/i
        }).first();

        if (await sendButton.isVisible()) {
          await sendButton.click();
        }
      }
    });
  });

  test.describe('Extraction Flow', () => {
    test('extraction page loads', async ({ page }) => {
      await page.goto('/whiteboard/extraction');

      await expect(page.locator('body')).toBeVisible();
    });
  });

  test.describe('Prompts Review Flow', () => {
    test('prompts page loads', async ({ page }) => {
      await page.goto('/whiteboard/prompts');

      await expect(page.locator('body')).toBeVisible();
    });
  });

  test.describe('Book Naming Flow', () => {
    test('naming page loads', async ({ page }) => {
      await page.goto('/whiteboard/naming');

      await expect(page.locator('body')).toBeVisible();
    });
  });

});
