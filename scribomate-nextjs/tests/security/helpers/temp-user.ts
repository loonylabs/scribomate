// tests/security/helpers/temp-user.ts
// Temporary user helper for deletion tests (no browser needed).
// Creates users via direct SQL and signs in via Supabase to get auth cookies.

import { createClient } from '@supabase/supabase-js';
import { execLocalSQL, execLocalSQLPiped } from './db';
import { api } from './api';

export const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';
export const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const LOCAL_PROJECT_REF = '127';

export interface TempUser {
  id: string;
  email: string;
  accessToken: string;
  cookie: string;
  cleanup: () => void;
}

/**
 * Create a temporary user for deletion testing.
 * Inserts directly into auth.users + auth.identities via SQL (same pattern as seed.sql).
 * The handle_new_user trigger auto-creates user_profiles and bill_quota_balances.
 */
export async function createTempUser(
  email: string,
  password: string = 'TempUser-2026!',
): Promise<TempUser> {
  // 1. Generate a UUID for the new user
  const userId = execLocalSQL('SELECT gen_random_uuid()').trim();

  // 2. Insert auth.users + identity via stdin pipe (avoids shell escaping issues)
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
  `;
  execLocalSQLPiped(sql);

  // 3. Sign in to get session tokens
  const supabase = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.session) {
    throw new Error(`Failed to sign in temp user: ${error?.message ?? 'no session'}`);
  }

  // 4. Build auth cookie
  const sessionObj = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      email,
      app_metadata: data.user.app_metadata,
      user_metadata: data.user.user_metadata,
      aud: 'authenticated',
    },
  };

  const encoded = 'base64-' + Buffer.from(JSON.stringify(sessionObj)).toString('base64url');
  const cookie = `sb-${LOCAL_PROJECT_REF}-auth-token=${encoded}`;

  return {
    id: userId,
    email,
    accessToken: data.session.access_token,
    cookie,
    cleanup: () => {
      try {
        execLocalSQL(`DELETE FROM auth.users WHERE id = '${userId}'`);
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
  cookie: string,
  title: string = 'E2E Deletion Test Book',
): Promise<string> {
  const response = await api.post('/api/books', { title }, cookie);

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Failed to create test book (${response.status}): ${body}`);
  }

  const data = await response.json();
  return data.data?.book?.id || data.id || data.book?.id;
}
