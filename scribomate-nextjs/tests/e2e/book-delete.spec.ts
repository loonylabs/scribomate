/**
 * Book Deletion E2E Test
 *
 * Tests deleting books via the BookManagementDialog.
 * Flow: Dashboard → RecentBooks "Alle anzeigen" → BookManagementDialog → Delete books
 *
 * This test is useful for cleaning up test books created by other tests.
 *
 * Usage:
 *   Normal (delete up to 3 books, keep at least 1):
 *     npx playwright test book-delete.spec.ts --project=chromium --headed
 *
 *   Delete ALL books (until list is empty):
 *     npx playwright test book-delete.spec.ts --project=chromium --headed --grep="@all"
 */

import { test, expect, Page, BrowserContext, Browser } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

import {
  LOCAL_SUPABASE_URL as SUPABASE_URL,
  LOCAL_ANON_KEY as SUPABASE_ANON_KEY,
  LOCAL_PROJECT_REF as PROJECT_REF,
  LOCAL_TEST_USER as TEST_USER,
} from './fixtures/local-supabase';


// Screenshot output directory
const SCREENSHOT_DIR = 'tests/e2e/screenshots/book-delete';

function stringToBase64URL(str: string): string {
  return Buffer.from(str).toString('base64url');
}

/**
 * Shared setup: authenticate and navigate to BookManagementDialog
 */
async function setupAndOpenDialog(browser: Browser): Promise<{ page: Page; context: BrowserContext }> {
  // 1. Get session
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: TEST_USER.email,
    password: TEST_USER.password
  });

  if (error || !data.session) {
    throw new Error(`Login failed: ${error?.message}`);
  }

  console.log('User ID:', data.user?.id);

  // 2. Set up authenticated browser
  const sessionObj = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at,
    expires_in: data.session.expires_in,
    token_type: data.session.token_type,
    user: data.session.user
  };
  const encodedSession = 'base64-' + stringToBase64URL(JSON.stringify(sessionObj));

  const context = await browser.newContext();
  await context.addCookies([{
    name: `sb-${PROJECT_REF}-auth-token`,
    value: encodedSession,
    domain: 'localhost',
    path: '/',
    httpOnly: false,
    secure: false,
    sameSite: 'Lax'
  }]);

  const page = await context.newPage();

  // 3. Go to homepage and set language
  await page.goto('http://localhost:3000');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);

  const langToggle = page.locator('button:has-text("EN")').first();
  if (await langToggle.isVisible({ timeout: 2000 }).catch(() => false)) {
    await langToggle.click();
    console.log('Switched language from EN to DE');
    await page.waitForTimeout(1000);
  }

  // 4. On Dashboard — click "Alle anzeigen" in RecentBooks section to open BookManagementDialog
  console.log('Looking for "Alle anzeigen" button in RecentBooks...');
  await page.screenshot({ path: `${SCREENSHOT_DIR}/1-dashboard.png` });
  const viewAllBtn = page.locator('button:has-text("Alle anzeigen"), button:has-text("View all")').first();
  await expect(viewAllBtn).toBeVisible({ timeout: 10000 });
  await viewAllBtn.click();
  console.log('Clicked "Alle anzeigen"');

  // 5. Wait for dialog to open
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SCREENSHOT_DIR}/2-dialog-opened.png` });

  return { page, context };
}

/**
 * Delete a single book (click delete button and confirm)
 * Returns true if deletion was successful, false if no books to delete
 */
async function deleteOneBook(page: Page, index: number): Promise<boolean> {
  const deleteButtons = page.locator('button[class*="bg-red"]');
  const currentCount = await deleteButtons.count();

  if (currentCount === 0) {
    console.log('No more books to delete');
    return false;
  }

  console.log(`Current delete buttons: ${currentCount}`);

  // Click first delete button
  const firstDeleteBtn = deleteButtons.first();
  await firstDeleteBtn.click();
  console.log('Clicked delete button');

  // Wait for confirm dialog
  await page.waitForTimeout(500);

  // Find and click confirm button
  const confirmDeleteBtn = page.locator('button').filter({
    hasText: /^Löschen$|^Delete$|^Bestätigen$/
  }).last();

  if (await confirmDeleteBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await confirmDeleteBtn.click();
    console.log('Clicked confirm delete');
  } else {
    await page.keyboard.press('Enter');
    console.log('Pressed Enter to confirm');
  }

  // Wait for deletion to complete
  await page.waitForTimeout(2000);
  console.log(`Deleted book ${index + 1}`);

  return true;
}

test.describe('Book Deletion', () => {

  test('delete books via BookManagementDialog', async ({ browser }) => {
    test.setTimeout(120000); // 2 minutes

    const { page, context } = await setupAndOpenDialog(browser);

    // Find delete buttons in the dialog
    const deleteButtons = page.locator('button[class*="bg-red"]');
    const initialDeleteCount = await deleteButtons.count();
    console.log(`Found ${initialDeleteCount} delete buttons`);

    if (initialDeleteCount === 0) {
      console.log('No books to delete in dialog');
      await page.keyboard.press('Escape');
      await context.close();
      return;
    }

    // Delete up to 3 books, keep at least 1
    const maxDeletions = Math.min(3, initialDeleteCount - 1);
    let deletedCount = 0;

    for (let i = 0; i < maxDeletions; i++) {
      console.log(`\n--- Deletion ${i + 1}/${maxDeletions} ---`);

      const currentDeleteBtns = page.locator('button[class*="bg-red"]');
      const currentCount = await currentDeleteBtns.count();

      if (currentCount <= 1) {
        console.log('Only 1 book left, stopping deletions');
        break;
      }

      if (await deleteOneBook(page, i)) {
        deletedCount++;
      }
    }

    await page.screenshot({ path: `${SCREENSHOT_DIR}/3-after-deletions.png` });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    console.log(`\n--- Summary ---`);
    console.log(`Initial books: ${initialDeleteCount}`);
    console.log(`Deleted: ${deletedCount}`);
    console.log(`\n✅ Book deletion test completed!`);

    await context.close();
  });

  test('@all delete ALL books until list is empty', async ({ browser }) => {
    test.setTimeout(600000); // 10 minutes for large lists

    const { page, context } = await setupAndOpenDialog(browser);

    // Find delete buttons in the dialog
    const deleteButtons = page.locator('button[class*="bg-red"]');
    const initialDeleteCount = await deleteButtons.count();
    console.log(`Found ${initialDeleteCount} delete buttons - will delete ALL`);

    if (initialDeleteCount === 0) {
      console.log('No books to delete in dialog');
      await page.keyboard.press('Escape');
      await context.close();
      return;
    }

    // Delete ALL books until none remain
    let deletedCount = 0;
    const maxIterations = 1000; // Safety limit

    for (let i = 0; i < maxIterations; i++) {
      const currentDeleteBtns = page.locator('button[class*="bg-red"]');
      const currentCount = await currentDeleteBtns.count();

      if (currentCount === 0) {
        console.log('\n🎉 All books deleted! List is now empty.');
        break;
      }

      console.log(`\n--- Deletion ${i + 1} (${currentCount} remaining) ---`);

      if (await deleteOneBook(page, i)) {
        deletedCount++;
      } else {
        break;
      }
    }

    await page.screenshot({ path: `${SCREENSHOT_DIR}/3-after-all-deletions.png` });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    console.log(`\n--- Summary ---`);
    console.log(`Initial books: ${initialDeleteCount}`);
    console.log(`Deleted: ${deletedCount}`);
    console.log(`Remaining: ${initialDeleteCount - deletedCount}`);
    console.log(`\n✅ Delete ALL books completed!`);

    await context.close();
  });

});
