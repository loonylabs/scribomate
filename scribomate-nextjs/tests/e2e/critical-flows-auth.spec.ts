import { test, expect, type BrowserContext } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';

/**
 * CRITICAL FLOWS — Authenticated.
 *
 * Tests the auth-only flows from the post-merge manual checklist:
 *   - approved user on `/` → server-redirected to `/dashboard`
 *   - approved user on `/dashboard` sees the dashboard
 *   - logout from `/dashboard` lands on `/`
 *   - protected app routes load after login (whiteboard / book-creator / settings)
 *
 * Self-contained setup (no fixture user required):
 *   1. Reads the local Docker Supabase keys via `npx supabase status -o json`.
 *      This way we always get whatever keys the running local Supabase
 *      uses, even after key rotations (and avoids stale `.env.local`).
 *   2. Skips with a clear message if local Supabase isn't running.
 *   3. In beforeAll: creates a dedicated e2e user via the Admin API and
 *      flips their account_status to 'approved' so the proxy redirects.
 *   4. In afterAll: deletes the test user.
 *
 * Run with:
 *   npx playwright test tests/e2e/critical-flows-auth.spec.ts --project=chromium
 */

const TEST_EMAIL = `e2e-critical-flows-${Date.now()}@scribomate.local`;
const TEST_PASSWORD = 'e2e-test-password-not-secret';

interface SupabaseEnv {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  projectRef: string;
}

function readEnv(): SupabaseEnv | null {
  // Read the keys directly from the running local Supabase. This avoids
  // stale .env.local (the user's env may have been generated against a
  // different JWT secret than the current Docker container).
  let raw: string;
  try {
    raw = execSync('npx supabase status -o json', {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 30_000,
    });
  } catch {
    return null;
  }
  // The CLI prefixes the JSON with a "Stopped services:" line that is NOT
  // valid JSON. Slice from the first '{'.
  const jsonStart = raw.indexOf('{');
  if (jsonStart < 0) return null;
  let parsed: Record<string, string>;
  try {
    parsed = JSON.parse(raw.slice(jsonStart));
  } catch {
    return null;
  }
  const url = parsed.API_URL;
  const anonKey = parsed.ANON_KEY;
  const serviceRoleKey = parsed.SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceRoleKey) return null;
  // Match supabase-js' cookie-naming algorithm: ref = hostname.split('.')[0].
  // For http://127.0.0.1:54321 that yields '127' → cookie 'sb-127-auth-token'.
  // For https://abc.supabase.co that yields 'abc' → cookie 'sb-abc-auth-token'.
  let projectRef = 'demo';
  try {
    projectRef = new URL(url).hostname.split('.')[0];
  } catch {
    // keep default
  }
  return { url, anonKey, serviceRoleKey, projectRef };
}

function isLocalSupabase(env: SupabaseEnv): boolean {
  return env.url.includes('127.0.0.1') || env.url.includes('localhost');
}

function stringToBase64URL(str: string): string {
  return Buffer.from(str).toString('base64url');
}

function getCookieDomain(baseURL: string | undefined): string {
  if (!baseURL) return 'localhost';
  try {
    return new URL(baseURL).hostname;
  } catch {
    return 'localhost';
  }
}

const env = readEnv();
const skipReason = !env
  ? 'No .env.local with Supabase keys found'
  : !isLocalSupabase(env)
    ? `SUPABASE_URL points to ${env.url} — auth flows need local Docker Supabase (email/password login)`
    : null;

let testUserId: string | null = null;

test.beforeAll(async () => {
  test.skip(skipReason !== null, skipReason ?? '');
  if (!env) return;

  const admin = createClient(env.url, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  if (createErr || !created.user) {
    throw new Error(`Failed to create test user: ${createErr?.message}`);
  }
  testUserId = created.user.id;

  // Set account_status to 'approved' so the proxy redirects this user
  // from / to /dashboard. The user_profiles row is auto-created by a
  // trigger; we just upsert the field.
  const { error: profileErr } = await admin
    .from('user_profiles')
    .upsert({ id: testUserId, account_status: 'approved', role: 'user' });
  if (profileErr) {
    throw new Error(`Failed to set account_status: ${profileErr.message}`);
  }
});

test.afterAll(async () => {
  if (!env || !testUserId) return;
  const admin = createClient(env.url, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  await admin.auth.admin.deleteUser(testUserId).catch(() => {
    // best effort — DB cleanup happens via cascade on auth.users delete
  });
});

async function loginAsTestUser(
  context: BrowserContext,
  baseURL: string | undefined,
) {
  if (!env) throw new Error('No env loaded');
  const supabase = createClient(env.url, env.anonKey);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
  });
  if (error || !data.session) {
    throw new Error(`Test login failed: ${error?.message}`);
  }
  const sessionObj = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at,
    expires_in: data.session.expires_in,
    token_type: data.session.token_type,
    user: data.session.user,
  };
  const encoded = 'base64-' + stringToBase64URL(JSON.stringify(sessionObj));
  await context.addCookies([
    {
      name: `sb-${env.projectRef}-auth-token`,
      value: encoded,
      domain: getCookieDomain(baseURL),
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);
}

// Same dev-server compilation race as critical-flows-anon: the FIRST
// request to an uncompiled route can be slow under parallel-worker load.
// Allow up to 2 retries; assertions are unchanged.
test.describe.configure({ retries: 2 });

test.describe('Authenticated flows', () => {
  test('Approved user on / is server-redirected to /dashboard', async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext();
    await loginAsTestUser(ctx, baseURL);
    const page = await ctx.newPage();

    await page.goto('/');
    await page.waitForURL(/\/dashboard$/, { timeout: 10_000 });
    expect(page.url()).toMatch(/\/dashboard$/);

    await ctx.close();
  });

  test('Approved user on /dashboard sees dashboard content', async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext();
    await loginAsTestUser(ctx, baseURL);
    const page = await ctx.newPage();

    await page.goto('/dashboard');
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10_000 });
    expect(page.url()).toMatch(/\/dashboard$/);

    await ctx.close();
  });

  test('Approved user can open /whiteboard', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext();
    await loginAsTestUser(ctx, baseURL);
    const page = await ctx.newPage();

    const res = await page.goto('/whiteboard');
    expect(res?.status()).toBe(200);
    expect(page.url()).toContain('/whiteboard');
    expect(page.url()).not.toContain('login=true');

    await ctx.close();
  });

  test('Approved user is redirected away from /book-creator (admin-only since 8875892f0)', async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext();
    await loginAsTestUser(ctx, baseURL);
    const page = await ctx.newPage();

    await page.goto('/book-creator');

    // Not a login bounce — the user is authenticated, just not an admin.
    expect(page.url()).toContain('/dashboard');
    expect(page.url()).not.toContain('login=true');

    await ctx.close();
  });

  test('Approved user direct hit on /settings still works (route group migration safety)', async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext();
    await loginAsTestUser(ctx, baseURL);
    const page = await ctx.newPage();

    const res = await page.goto('/settings');
    expect(res?.status()).toBe(200);
    expect(page.url()).toContain('/settings');

    await ctx.close();
  });

  test('Logout from /dashboard lands on /', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext();
    await loginAsTestUser(ctx, baseURL);
    const page = await ctx.newPage();

    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    const avatar = page.locator('[data-testid="user-avatar"]').first();
    await expect(avatar).toBeVisible({ timeout: 10_000 });
    await avatar.click();

    const logoutBtn = page
      .getByRole('button', { name: /logout|abmelden/i })
      .first();
    await expect(logoutBtn).toBeVisible({ timeout: 5_000 });
    await logoutBtn.click();

    // AuthContext.signOut() clears the session AND triggers
    // router.push('/') + router.refresh() so the user lands on the
    // marketing page immediately without needing a manual reload.
    await page.waitForURL(/\/$/, { timeout: 10_000 });
    expect(new URL(page.url()).pathname).toBe('/');

    // And the auth cookie is gone — confirm by trying a protected route.
    const guard = await page.goto('/dashboard');
    // The proxy should redirect unauthenticated requests away from
    // /dashboard. Either we follow into /?login=... or the response is
    // a 307 redirect.
    expect(guard?.status()).toBeLessThan(400);
    expect(page.url()).not.toMatch(/\/dashboard$/);

    await ctx.close();
  });

  test('Pending user sees waitlist banner instead of dashboard', async ({
    browser,
    baseURL,
  }) => {
    if (!env || !testUserId) test.skip();

    // Flip the existing test user to pending for this single test
    const admin = createClient(env!.url, env!.serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await admin
      .from('user_profiles')
      .update({ account_status: 'pending' })
      .eq('id', testUserId);

    try {
      const ctx = await browser.newContext();
      await loginAsTestUser(ctx, baseURL);
      const page = await ctx.newPage();

      await page.goto('/');
      // Pending user is NOT redirected — they see the marketing page
      expect(page.url()).toMatch(/\/$/);

      // Waitlist banner is rendered (text is i18n-driven; check for the
      // distinctive Clock icon or the banner container by class).
      const banner = page.locator('text=/(waitlist|warteliste)/i').first();
      await expect(banner).toBeVisible({ timeout: 5_000 });

      await ctx.close();
    } finally {
      // Restore approved status so the rest of the suite still works
      await admin
        .from('user_profiles')
        .update({ account_status: 'approved' })
        .eq('id', testUserId!);
    }
  });
});
