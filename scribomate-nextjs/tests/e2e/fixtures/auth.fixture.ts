/**
 * Auth fixture for E2E tests — local Supabase only.
 *
 * An E2E test must never sign in to a live database: it creates books and
 * deletions wherever it runs, and it must not depend on credentials checked
 * into the repository.
 *
 * It uses the seeded local account. Credentials come from `local-auth.fixture.ts`, whose users are
 * created by `supabase/seed.sql` — no secret is stored here.
 *
 * Note the split between the two hosts: the session cookie is *named* after the
 * Supabase host (127.0.0.1 → `sb-127-auth-token`) but must be *scoped* to the
 * app host, which the dev server binds as `localhost`. Getting that wrong means
 * the cookie is silently never sent.
 */

import { test as base, Page, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { TEST_USERS } from './local-auth.fixture';

const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

/** Cookie name follows the Supabase hostname: '127.0.0.1'.split('.')[0]. */
const AUTH_COOKIE_NAME = 'sb-127-auth-token';

/** Where the app is served — the dev server binds `--hostname localhost`. */
const APP_HOST = 'localhost';

/** Ordinary user; the admin fixture lives in local-auth.fixture.ts. */
const TEST_USER = TEST_USERS.approved;

export const test = base.extend<{
  authenticatedPage: Page;
}>({
  authenticatedPage: async ({ browser }, use) => {
    const supabase = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: TEST_USER.email,
      password: TEST_USER.password,
    });

    if (error || !data.session) {
      throw new Error(
        `Login failed for ${TEST_USER.email}: ${error?.message ?? 'no session'}. ` +
          'Is local Supabase running and has seed.sql been applied?'
      );
    }

    const sessionObj = {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      expires_in: data.session.expires_in,
      token_type: data.session.token_type,
      user: data.session.user,
    };

    // @supabase/ssr encodes the cookie value as base64url behind a "base64-" marker.
    const encodedSession =
      'base64-' + Buffer.from(JSON.stringify(sessionObj)).toString('base64url');

    const context = await browser.newContext();
    await context.addCookies([
      {
        name: AUTH_COOKIE_NAME,
        value: encodedSession,
        domain: APP_HOST,
        path: '/',
        httpOnly: false,
        secure: false,
        sameSite: 'Lax',
      },
    ]);

    const page = await context.newPage();
    await page.goto(`http://${APP_HOST}:3000`);
    await page.waitForLoadState('networkidle');

    await use(page);
    await context.close();
  },
});

/** Test without authentication */
export const publicTest = base;

export { expect };
