/**
 * Whiteboard Page Reload E2E Test
 *
 * Tests that whiteboard session is properly restored after F5 page reload.
 * This specifically tests the fix where direct navigation to sub-pages
 * (e.g., /whiteboard/conversation?bookId=...) would fail because the entry
 * page was bypassed.
 *
 * The fix: WhiteboardLayout now handles session initialization, ensuring
 * all whiteboard pages have access to a valid session regardless of entry point.
 */

import { test, expect, Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

// Supabase connection details
import {
  LOCAL_SUPABASE_URL as SUPABASE_URL,
  LOCAL_ANON_KEY as SUPABASE_ANON_KEY,
  LOCAL_PROJECT_REF as PROJECT_REF,
  LOCAL_TEST_USER as TEST_USER,
} from './fixtures/local-supabase';


// Screenshot output directory
const SCREENSHOT_DIR = 'tests/e2e/screenshots/whiteboard';

function stringToBase64URL(str: string): string {
  return Buffer.from(str).toString('base64url');
}

/**
 * Helper to wait for conversation content to be visible
 */
async function waitForConversationContent(page: Page, timeout = 15000): Promise<boolean> {
  try {
    // Wait for either welcome message or assistant message bubble
    await page.waitForSelector(
      '[data-testid="conversation-bubble"], [data-testid="assistant-message"], text=/Genre|Thema|Geschichte/',
      { timeout }
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Helper to count conversation messages on the page
 */
async function countVisibleMessages(page: Page): Promise<number> {
  // Count message bubbles in the conversation area
  const bubbles = await page.locator('[data-testid="conversation-bubble"], [data-testid="assistant-message"], [data-testid="user-message"]').count();
  return bubbles;
}

/**
 * Helper to get the current book ID from the URL
 */
function getBookIdFromUrl(url: string): string | null {
  const match = url.match(/bookId=([a-f0-9-]+)/);
  return match ? match[1] : null;
}

test.describe('Whiteboard Page Reload Tests', () => {

  test('conversation page restores session after F5 reload', async ({ browser }) => {
    // 1. Authenticate
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: TEST_USER.email,
      password: TEST_USER.password
    });

    if (error || !data.session) {
      throw new Error(`Login failed: ${error?.message}`);
    }

    console.log('✅ Authenticated as:', data.user?.email);

    // 2. Set up authenticated browser context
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

    // 3. Create a new book and start whiteboard
    await page.goto('http://localhost:3000/mode-type-selection');
    await page.waitForLoadState('networkidle');
    console.log('📍 On mode-type-selection page');

    // Click on "Kinderbuch" or first book type
    const kinderbuchBtn = page.locator('text=Kinderbuch').first();
    if (await kinderbuchBtn.isVisible().catch(() => false)) {
      await kinderbuchBtn.click();
      console.log('   Selected Kinderbuch');
      await page.waitForTimeout(1000);
    }

    // Click on "Whiteboard-Ideenfindung"
    const whiteboardBtn = page.locator('text=Whiteboard-Ideenfindung').first();
    await expect(whiteboardBtn).toBeVisible({ timeout: 5000 });
    await whiteboardBtn.click();
    console.log('   Started Whiteboard');
    await page.waitForTimeout(2000);

    // 4. Navigate through strategy selection if present
    if (page.url().includes('strategy-selection')) {
      const dialogBtn = page.locator('text=Dialog').first();
      await dialogBtn.click();
      console.log('   Selected Dialog strategy');
      await page.waitForTimeout(1000);

      const keineIdeeBtn = page.locator('text=Keine Idee').first();
      if (await keineIdeeBtn.isVisible().catch(() => false)) {
        await keineIdeeBtn.click();
        console.log('   Selected Keine Idee');
      }
      await page.waitForTimeout(2000);
    }

    // Handle Start Over modal if present
    const startOverModal = page.locator('text=Start Over?');
    if (await startOverModal.isVisible({ timeout: 2000 }).catch(() => false)) {
      const startOverBtn = page.locator('button:has-text("Start Over")').last();
      await startOverBtn.click();
      console.log('   Clicked Start Over');
      await page.waitForTimeout(2000);
    }

    // 5. Wait for conversation page to load with content
    console.log('📍 On conversation page:', page.url());
    await page.screenshot({ path: `${SCREENSHOT_DIR}/reload-1-initial-load.png` });

    // Wait for welcome message
    const hasContent = await waitForConversationContent(page);
    expect(hasContent, 'Should have initial conversation content').toBe(true);
    console.log('✅ Welcome message visible');

    // Get the book ID from URL for later verification
    const bookId = getBookIdFromUrl(page.url());
    console.log('   Book ID:', bookId);

    // Count initial messages
    const initialMessageCount = await countVisibleMessages(page);
    console.log('   Initial message count:', initialMessageCount);

    // 6. Store the current URL
    const conversationUrl = page.url();
    console.log('   Stored URL for reload:', conversationUrl);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/reload-2-before-reload.png` });

    // 7. Simulate F5 page reload
    console.log('\n🔄 Performing F5 reload...');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    console.log('📍 After reload:', page.url());
    await page.screenshot({ path: `${SCREENSHOT_DIR}/reload-3-after-reload.png` });

    // 8. ASSERTION: Should still be on conversation page (not redirected to error/home)
    expect(page.url()).toContain('/whiteboard/conversation');
    console.log('✅ Still on conversation page');

    // 9. ASSERTION: Should still have the same book ID
    const reloadBookId = getBookIdFromUrl(page.url());
    expect(reloadBookId).toBe(bookId);
    console.log('✅ Book ID preserved:', reloadBookId);

    // 10. ASSERTION: Conversation content should be restored
    const hasContentAfterReload = await waitForConversationContent(page);
    expect(hasContentAfterReload, 'Should have conversation content after reload').toBe(true);
    console.log('✅ Conversation content restored after reload');

    // 11. ASSERTION: Message count should be preserved
    const reloadMessageCount = await countVisibleMessages(page);
    console.log('   Message count after reload:', reloadMessageCount);
    // Note: Message count might be same or +1 depending on welcome message behavior
    expect(reloadMessageCount).toBeGreaterThanOrEqual(initialMessageCount);
    console.log('✅ Messages preserved');

    // 12. ASSERTION: Page should not show loading spinner indefinitely
    const spinner = page.locator('.animate-spin').first();
    const spinnerVisible = await spinner.isVisible({ timeout: 1000 }).catch(() => false);
    // If spinner is visible, wait for it to disappear (session loading)
    if (spinnerVisible) {
      await expect(spinner).not.toBeVisible({ timeout: 10000 });
    }
    console.log('✅ No indefinite loading state');

    // 13. ASSERTION: Input field should be visible and functional
    const input = page.locator('input[placeholder*="message"], input[placeholder*="Nachricht"], textarea').first();
    await expect(input).toBeVisible({ timeout: 5000 });
    console.log('✅ Input field visible and ready');

    await page.screenshot({ path: `${SCREENSHOT_DIR}/reload-4-final.png` });

    // ============================================
    // TEST SUMMARY
    // ============================================
    console.log('\n' + '='.repeat(60));
    console.log('TEST SUMMARY - Whiteboard Page Reload');
    console.log('='.repeat(60));
    console.log('✅ All reload tests passed:');
    console.log('   - Page stays on /whiteboard/conversation');
    console.log('   - Book ID preserved after reload');
    console.log('   - Conversation content restored');
    console.log('   - Messages preserved');
    console.log('   - No stuck loading state');
    console.log('   - Input field functional');
    console.log('='.repeat(60));

    // Cleanup
    await context.close();
  });

  test('direct navigation to conversation page loads session', async ({ browser }) => {
    // This test simulates a user bookmarking the conversation URL
    // and navigating directly to it (bypassing the entry page)

    // 1. Authenticate
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: TEST_USER.email,
      password: TEST_USER.password
    });

    if (error || !data.session) {
      throw new Error(`Login failed: ${error?.message}`);
    }

    console.log('✅ Authenticated as:', data.user?.email);

    // 2. Set up authenticated browser context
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

    // 3. First, get a valid book ID by creating a book
    await page.goto('http://localhost:3000/mode-type-selection');
    await page.waitForLoadState('networkidle');

    const kinderbuchBtn = page.locator('text=Kinderbuch').first();
    if (await kinderbuchBtn.isVisible().catch(() => false)) {
      await kinderbuchBtn.click();
      await page.waitForTimeout(1000);
    }

    const whiteboardBtn = page.locator('text=Whiteboard-Ideenfindung').first();
    await expect(whiteboardBtn).toBeVisible({ timeout: 5000 });
    await whiteboardBtn.click();
    await page.waitForTimeout(3000);

    // Navigate through strategy selection if present
    if (page.url().includes('strategy-selection')) {
      const dialogBtn = page.locator('text=Dialog').first();
      await dialogBtn.click();
      await page.waitForTimeout(1000);
      const keineIdeeBtn = page.locator('text=Keine Idee').first();
      if (await keineIdeeBtn.isVisible().catch(() => false)) {
        await keineIdeeBtn.click();
      }
      await page.waitForTimeout(2000);
    }

    // Handle Start Over modal if present
    const startOverModal = page.locator('text=Start Over?');
    if (await startOverModal.isVisible({ timeout: 2000 }).catch(() => false)) {
      const startOverBtn = page.locator('button:has-text("Start Over")').last();
      await startOverBtn.click();
      await page.waitForTimeout(2000);
    }

    // Get the book ID
    const bookId = getBookIdFromUrl(page.url());
    console.log('📍 Created book with ID:', bookId);

    // Wait for session to be established
    await waitForConversationContent(page);

    // 4. Now simulate direct navigation (new browser context, clear session memory)
    console.log('\n🔗 Simulating direct navigation to bookmarked URL...');

    // Create a new page in the same context (simulates new tab with bookmark)
    const page2 = await context.newPage();

    // Navigate directly to conversation URL (bypassing entry page)
    const directUrl = `http://localhost:3000/whiteboard/conversation?bookId=${bookId}`;
    console.log('   Direct URL:', directUrl);

    await page2.goto(directUrl);
    await page2.waitForLoadState('networkidle');
    await page2.waitForTimeout(2000);

    console.log('📍 After direct navigation:', page2.url());
    await page2.screenshot({ path: `${SCREENSHOT_DIR}/direct-nav-result.png` });

    // 5. ASSERTION: Should be on conversation page (not error page)
    expect(page2.url()).toContain('/whiteboard/conversation');
    console.log('✅ Direct navigation successful');

    // 6. ASSERTION: Should show conversation content (session loaded)
    const hasContent = await waitForConversationContent(page2);
    expect(hasContent, 'Should have conversation content on direct navigation').toBe(true);
    console.log('✅ Session loaded on direct navigation');

    // 7. ASSERTION: Input should be visible (page fully functional)
    const input = page2.locator('input[placeholder*="message"], input[placeholder*="Nachricht"], textarea').first();
    await expect(input).toBeVisible({ timeout: 5000 });
    console.log('✅ Page fully functional');

    // ============================================
    // TEST SUMMARY
    // ============================================
    console.log('\n' + '='.repeat(60));
    console.log('TEST SUMMARY - Direct Navigation');
    console.log('='.repeat(60));
    console.log('✅ Direct navigation test passed:');
    console.log('   - Direct URL navigation works');
    console.log('   - Session loaded (layout guard works)');
    console.log('   - Page fully functional');
    console.log('='.repeat(60));

    // Cleanup
    await page.close();
    await page2.close();
    await context.close();
  });

});
