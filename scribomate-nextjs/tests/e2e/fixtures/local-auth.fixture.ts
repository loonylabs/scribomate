// tests/e2e/fixtures/local-auth.fixture.ts
// Local multi-user auth fixture for security E2E tests against local Supabase.
// Provides pre-authenticated pages for admin, approved, and pending users.

import { test as base, expect, BrowserContext, Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';
import { execLocalSQL } from '../helpers/db-helper';

const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
// Cookie name is derived from hostname: new URL(supabaseUrl).hostname.split('.')[0]
// For http://127.0.0.1:54321 → hostname '127.0.0.1' → split('.')[0] = '127'
const LOCAL_PROJECT_REF = '127';

// Hosts the auth cookie is planted on.
//
// The cookie NAME comes from the Supabase host; the cookie DOMAIN must match
// the APP host, and those are not the same thing. playwright.config.ts sets
// baseURL to http://localhost:3000, so a cookie scoped to '127.0.0.1' is never
// sent — the browser treats the two as different hosts. Every authenticated
// security test then ran as an anonymous visitor and landed on the marketing
// page. Tests that assert the absence of something (no waitlist screen, no
// error) stayed green throughout, proving nothing.
//
// Both hosts are covered so the suite survives whichever one baseURL points at.
const APP_HOSTS = ['localhost', '127.0.0.1'] as const;

// Pre-defined test users (must match seed.sql)
export const TEST_USERS = {
  admin: {
    id: 'e2e00000-0000-4000-a000-000000000001',
    email: 'e2e-admin@scribomate.test',
    password: 'Test-Admin-2026!',
  },
  approved: {
    id: 'e2e00000-0000-4000-a000-000000000002',
    email: 'e2e-approved@scribomate.test',
    password: 'Test-Approved-2026!',
  },
  pending: {
    id: 'e2e00000-0000-4000-a000-000000000003',
    email: 'e2e-pending@scribomate.test',
    password: 'Test-Pending-2026!',
  },
} as const;

// Seed book IDs for cross-referencing in tests
export const TEST_BOOKS = {
  adminBook: 'e2e00000-0000-4000-b001-000000000001',
  approvedBook: 'e2e00000-0000-4000-b001-000000000002',
} as const;

type UserRole = keyof typeof TEST_USERS;

// The consent gate covers every authenticated page until the user has accepted
// CURRENT_TOS_VERSION, so a seed user who never accepted it meets a blocking
// modal instead of the page under test — which is what the gate is supposed to
// do, and which has nothing to do with what these tests assert.
//
// Derived from the constant rather than written into seed.sql on purpose: a
// hardcoded version would silently go stale at the next terms change and the
// suite would fail as a puzzle rather than as a finding. The gate itself keeps
// its own coverage in TermsConsentGate.test.tsx and terms-termination-flow.
//
// Single-line SQL: execSync goes through cmd.exe on Windows, which reads one
// line and would truncate the statement at the first newline without an error.
function ensureCurrentTosAccepted(userId: string, email: string): void {
  execLocalSQL(
    `INSERT INTO public.aud_tos_acceptances (user_id, email_at_acceptance, tos_version) SELECT '${userId}', '${email}', '${CURRENT_TOS_VERSION}' WHERE NOT EXISTS (SELECT 1 FROM public.aud_tos_acceptances WHERE user_id = '${userId}' AND tos_version = '${CURRENT_TOS_VERSION}')`,
  );
}

async function createAuthenticatedPage(
  browser: import('@playwright/test').Browser,
  role: UserRole,
): Promise<{ context: BrowserContext; page: Page }> {
  const user = TEST_USERS[role];
  const supabase = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);

  const { data, error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });

  if (error || !data.session) {
    throw new Error(
      `Failed to authenticate ${role} (${user.email}): ${error?.message ?? 'no session'}`,
    );
  }

  ensureCurrentTosAccepted(data.user.id, user.email);

  const sessionObj = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: data.user.id,
      email: data.user.email,
      app_metadata: data.user.app_metadata,
      user_metadata: data.user.user_metadata,
      aud: 'authenticated',
    },
  };

  const encoded =
    'base64-' + Buffer.from(JSON.stringify(sessionObj)).toString('base64url');

  const context = await browser.newContext();
  await context.addCookies(
    APP_HOSTS.map((domain) => ({
      name: `sb-${LOCAL_PROJECT_REF}-auth-token`,
      value: encoded,
      domain,
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax' as const,
    })),
  );

  const page = await context.newPage();
  return { context, page };
}

// Extend Playwright's test with fixture pages
export const test = base.extend<{
  adminPage: Page;
  approvedPage: Page;
  pendingPage: Page;
}>({
  adminPage: async ({ browser }, use) => {
    const { context, page } = await createAuthenticatedPage(browser, 'admin');
    await use(page);
    await context.close();
  },
  approvedPage: async ({ browser }, use) => {
    const { context, page } = await createAuthenticatedPage(
      browser,
      'approved',
    );
    await use(page);
    await context.close();
  },
  pendingPage: async ({ browser }, use) => {
    const { context, page } = await createAuthenticatedPage(
      browser,
      'pending',
    );
    await use(page);
    await context.close();
  },
});

export { expect };
