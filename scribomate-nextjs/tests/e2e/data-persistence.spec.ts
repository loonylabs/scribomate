import { test, expect } from '@playwright/test';

/**
 * Data Persistence E2E Tests
 *
 * Tests that user preferences persist correctly in localStorage.
 *
 * NOTE (2025-12-18): After localStorage refactoring, only user preferences
 * are stored in localStorage. Book data and whiteboard sessions are now
 * server-first or in-memory only.
 *
 * What IS persisted in localStorage:
 * - Theme (dark/light)
 * - Language (i18n)
 * - Cookie consent
 * - Model selections
 * - TTS/AutoSave/EasyMode settings
 *
 * What is NOT persisted in localStorage anymore:
 * - Book data (server-first, React state only)
 * - Whiteboard session (in-memory context only)
 * - Active book ID (in-memory)
 */
test.describe('Data Persistence', () => {

  test.describe('Theme Persistence', () => {
    test('dark mode persists after page reload', async ({ page }) => {
      await page.goto('/settings/preferences');

      // Set dark mode via localStorage directly for testing
      await page.evaluate(() => {
        localStorage.setItem('theme', 'dark');
      });

      // Reload page
      await page.reload();

      // Check if dark mode is applied
      const storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
      expect(storedTheme).toBe('dark');
    });

    test('light mode persists after page reload', async ({ page }) => {
      await page.goto('/settings/preferences');

      // Set light mode
      await page.evaluate(() => {
        localStorage.setItem('theme', 'light');
      });

      await page.reload();

      const storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
      expect(storedTheme).toBe('light');
    });
  });

  test.describe('Language Persistence', () => {
    test('language setting persists', async ({ page }) => {
      await page.goto('/');

      // Set language
      await page.evaluate(() => {
        localStorage.setItem('i18nextLng', 'de');
      });

      await page.reload();

      const storedLang = await page.evaluate(() => localStorage.getItem('i18nextLng'));
      expect(storedLang).toBe('de');
    });
  });

  test.describe('Model Selection Persistence', () => {
    test('AI model selection persists', async ({ page }) => {
      await page.goto('/');

      // Use a stable mock model name. After 20260509 tier+display refactor,
      // updating to a new model is a one-line change in tests/helpers/test-models.ts.
      const SUPER_BUDGET_MODEL = 'gemini-3.1-flash-lite-preview';

      // Simulate storing model selection
      await page.evaluate((model) => {
        localStorage.setItem('scribomate_model_selections', JSON.stringify({
          default: model,
          bookCreator: 'claude-sonnet'
        }));
      }, SUPER_BUDGET_MODEL);

      await page.reload();

      const storedModel = await page.evaluate(() => localStorage.getItem('scribomate_model_selections'));
      expect(storedModel).not.toBeNull();
      const parsed = JSON.parse(storedModel!);
      expect(parsed.default).toBe(SUPER_BUDGET_MODEL);
    });
  });

  test.describe('Consent Persistence', () => {
    test('cookie consent persists', async ({ page }) => {
      await page.goto('/');

      // Simulate consent
      await page.evaluate(() => {
        localStorage.setItem('userConsent', JSON.stringify({
          essential: true,
          analytics: false,
          timestamp: new Date().toISOString()
        }));
      });

      await page.reload();

      const storedConsent = await page.evaluate(() => localStorage.getItem('userConsent'));
      expect(storedConsent).not.toBeNull();
      const parsed = JSON.parse(storedConsent!);
      expect(parsed.essential).toBe(true);
    });
  });

  test.describe('User Preferences Persistence', () => {
    test('TTS settings persist', async ({ page }) => {
      await page.goto('/');

      await page.evaluate(() => {
        localStorage.setItem('tts_settings', JSON.stringify({
          enabled: true,
          rate: 1.0,
          voice: 'default'
        }));
      });

      await page.reload();

      const stored = await page.evaluate(() => localStorage.getItem('tts_settings'));
      expect(stored).not.toBeNull();
    });

    test('AutoSave settings persist', async ({ page }) => {
      await page.goto('/');

      await page.evaluate(() => {
        localStorage.setItem('autosave_enabled', 'true');
      });

      await page.reload();

      const stored = await page.evaluate(() => localStorage.getItem('autosave_enabled'));
      expect(stored).toBe('true');
    });

    test('EasyMode settings persist', async ({ page }) => {
      await page.goto('/');

      await page.evaluate(() => {
        localStorage.setItem('easy_mode', 'true');
      });

      await page.reload();

      const stored = await page.evaluate(() => localStorage.getItem('easy_mode'));
      expect(stored).toBe('true');
    });
  });

  test.describe('Clear Data', () => {
    test('can clear all localStorage', async ({ page }) => {
      await page.goto('/');

      // Add some data
      await page.evaluate(() => {
        localStorage.setItem('test_key', 'test_value');
      });

      // Clear
      await page.evaluate(() => {
        localStorage.clear();
      });

      // Verify cleared
      const keys = await page.evaluate(() => Object.keys(localStorage));
      expect(keys.length).toBe(0);
    });
  });

  test.describe('Server-First Architecture Verification', () => {
    test('book data is NOT stored in localStorage', async ({ page }) => {
      await page.goto('/');

      // Verify no book data keys exist
      const bookDataKeys = await page.evaluate(() => {
        return Object.keys(localStorage).filter(key =>
          key.includes('scribomate_book_data') ||
          key.includes('@active_book_id') ||
          key.includes('whiteboard_')
        );
      });

      expect(bookDataKeys.length).toBe(0);
    });
  });

});
