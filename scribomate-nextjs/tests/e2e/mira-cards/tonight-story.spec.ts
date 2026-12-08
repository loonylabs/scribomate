/**
 * Mira Cards — Tonight Story Creation E2E Smoke Test
 *
 * Flow: Login → /mira-cards/tonight → pick a playable pitch → "Erzählen" ("tell")
 *       → MiraPipelineProgress → /books/[id]/read
 *
 * THIS TEST IS SKIPPED BY DEFAULT because it triggers a real LLM call
 * (~2 minutes of pipeline runtime + actual cost). Enable only for
 * manual local verification:
 *
 *   npx playwright test mira-cards/tonight-story.spec.ts --project=chromium --headed
 *
 * Production cleanup: this test creates a book in cnt_books. Test must
 * delete it afterwards via Supabase service-role (see book-delete.spec.ts).
 */

import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

import {
  LOCAL_SUPABASE_URL as SUPABASE_URL,
  LOCAL_ANON_KEY as SUPABASE_ANON_KEY,
  LOCAL_PROJECT_REF as PROJECT_REF,
  LOCAL_TEST_USER as TEST_USER,
} from '../fixtures/local-supabase';


const SCREENSHOT_DIR = 'tests/e2e/screenshots/mira-cards-tonight';

function stringToBase64URL(str: string): string {
  return Buffer.from(str).toString('base64url');
}

async function loginAndOpenTonight(
  browser: Browser,
): Promise<{ page: Page; context: BrowserContext }> {
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: TEST_USER.email,
    password: TEST_USER.password,
  });
  if (error || !data.session) throw new Error(`Login failed: ${error?.message}`);
  const sessionObj = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at,
    expires_in: data.session.expires_in,
    token_type: data.session.token_type,
    user: data.session.user,
  };
  const encodedSession = 'base64-' + stringToBase64URL(JSON.stringify(sessionObj));
  const context = await browser.newContext();
  await context.addCookies([
    {
      name: `sb-${PROJECT_REF}-auth-token`,
      value: encodedSession,
      domain: 'localhost',
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);
  const page = await context.newPage();
  await page.goto('http://localhost:3000/mira-cards/tonight');
  await page.waitForLoadState('networkidle');
  return { page, context };
}

test.describe('Mira Cards — Tonight Story Creation', () => {
  test.skip(true, 'Real LLM call — manual run only. Cost ~2 min + credits.');

  test('tonight page loads with at least one pitch tile', async ({ browser }) => {
    const { page, context } = await loginAndOpenTonight(browser);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/1-tonight.png` });
    // At least 1 pitch tile (or "no pitches" message if age filter excludes all)
    const body = await page.locator('body').textContent();
    expect(body).toMatch(/Lina|Mortimer|Pim|Drache|Maulwurf|Glühwürmchen|miraCards.tonight.noPitches/);
    await context.close();
  });

  test('full story-creation flow ends in reader page', async ({ browser }) => {
    test.setTimeout(180_000); // 3 min for LLM pipeline
    const { page, context } = await loginAndOpenTonight(browser);
    // Click first playable pitch
    const playButton = page.locator('button:has-text("Erzählen")').first();
    if (await playButton.isVisible({ timeout: 5000 }).catch(() => false)) {
      await playButton.click();
      // Wait for pipeline + auto-redirect to /books/[id]/read
      await page.waitForURL(/\/books\/[a-f0-9-]+\/read/, { timeout: 180_000 });
      const url = page.url();
      expect(url).toMatch(/\/books\/[a-f0-9-]+\/read/);
    }
    await context.close();
  });
});
