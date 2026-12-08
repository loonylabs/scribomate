// tests/e2e/security/helpers/temp-user.helper.ts
// Helper for creating temporary users in E2E deletion tests.
// Uses direct SQL (like seed.sql) because Supabase CLI v2.x EdDSA JWT
// breaks auth.admin.createUser() with the demo HS256 service role key.

import { createClient } from '@supabase/supabase-js';
import { BrowserContext, Page, Browser } from '@playwright/test';
import { execLocalSQL, execLocalSQLPiped } from '../../helpers/db-helper';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';

const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const LOCAL_PROJECT_REF = '127';
// Both app hosts, so the suite survives whichever one baseURL points at.
const APP_HOSTS = ['localhost', '127.0.0.1'] as const;

export interface TempUser {
  id: string;
  email: string;
  session: { access_token: string; refresh_token: string };
  context: BrowserContext;
  page: Page;
  cleanup: () => Promise<void>;
}

/**
 * Create a temporary user for deletion testing.
 * Inserts directly into auth.users + auth.identities via SQL (same pattern as seed.sql).
 * The handle_new_user trigger auto-creates user_profiles and bill_quota_balances.
 */
export async function createTempUser(
  browser: Browser,
  email: string,
  password: string = 'TempUser-2026!',
): Promise<TempUser> {
  // 1. Generate a UUID for the new user
  const userId = execLocalSQL('SELECT gen_random_uuid()').trim();

  // 2. Insert auth.users + identity via stdin pipe (avoids shell escaping issues with JSON)
  // CRITICAL: confirmation_token etc. MUST be '' not NULL — GoTrue Scan fails on NULL strings
  const sql = `
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      is_super_admin, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      is_sso_user, is_anonymous
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', '${userId}',
      'authenticated', 'authenticated',
      '${email}', crypt('${password}', gen_salt('bf')),
      NOW(),
      '{"provider": "email", "providers": ["email"]}'::jsonb,
      '{"name": "E2E Temp User"}'::jsonb,
      NULL, NOW(), NOW(),
      '', '', '', '',
      false, false
    );

    INSERT INTO auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), '${userId}', '${email}', 'email',
      '{"sub": "${userId}", "email": "${email}"}'::jsonb,
      NOW(), NOW(), NOW()
    );

    UPDATE user_profiles SET account_status = 'approved' WHERE id = '${userId}';

    -- Past the consent gate. Without this the temp user meets the terms modal
    -- on every authenticated page and the flow under test never starts.
    -- Version comes from the constant, so a terms change cannot silently
    -- strand this helper.
    INSERT INTO public.aud_tos_acceptances (user_id, email_at_acceptance, tos_version)
    VALUES ('${userId}', '${email}', '${CURRENT_TOS_VERSION}');
  `;
  execLocalSQLPiped(sql);

  // 3. Sign in to get session tokens
  const anonClient = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);
  const { data: signInData, error: signInError } =
    await anonClient.auth.signInWithPassword({ email, password });

  if (signInError || !signInData.session)
    throw new Error(
      `Failed to sign in temp user: ${signInError?.message ?? 'no session'}`,
    );

  // 4. Create authenticated browser context with cookie
  const sessionObj = {
    access_token: signInData.session.access_token,
    refresh_token: signInData.session.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      email,
      app_metadata: signInData.user.app_metadata,
      user_metadata: signInData.user.user_metadata,
      aud: 'authenticated',
    },
  };

  const encoded =
    'base64-' + Buffer.from(JSON.stringify(sessionObj)).toString('base64url');

  const context = await browser.newContext();
  // The cookie NAME comes from the Supabase host, the cookie DOMAIN must match
  // the APP host — the same distinction local-auth.fixture.ts documents. This
  // helper was missed when that was fixed: scoped to 127.0.0.1 alone it is
  // never sent to a baseURL of localhost, the temp user browses anonymously,
  // and the flow under test dies on a login screen rather than on its subject.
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

  return {
    id: userId,
    email,
    session: {
      access_token: signInData.session.access_token,
      refresh_token: signInData.session.refresh_token,
    },
    context,
    page,
    cleanup: async () => {
      await context.close();
      // Force-delete user via SQL if test didn't complete deletion
      try {
        execLocalSQL(
          `DELETE FROM auth.users WHERE id = '${userId}'`,
        );
      } catch {
        // User may already be deleted by the test itself
      }
    },
  };
}

/**
 * Create a test book for a user via API.
 * Returns the book ID.
 */
export async function createTestBook(
  page: Page,
  title: string = 'E2E Deletion Test Book',
): Promise<string> {
  const response = await page.request.post('/api/books', {
    data: { title },
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok()) {
    const body = await response.text();
    throw new Error(
      `Failed to create test book (${response.status()}): ${body}`,
    );
  }

  const data = await response.json();
  return data.data?.book?.id || data.id || data.book?.id;
}
