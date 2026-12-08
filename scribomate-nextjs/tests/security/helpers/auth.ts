// tests/security/helpers/auth.ts
// Authentication helper for security API tests.
// Signs in via Supabase signInWithPassword and returns auth cookies for HTTP requests.

import { createClient } from '@supabase/supabase-js';

const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const LOCAL_PROJECT_REF = '127';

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

export const TEST_BOOKS = {
  adminBook: 'e2e00000-0000-4000-b001-000000000001',
  approvedBook: 'e2e00000-0000-4000-b001-000000000002',
} as const;

export type UserRole = keyof typeof TEST_USERS;

interface AuthSession {
  accessToken: string;
  refreshToken: string;
  cookie: string;
}

const sessionCache = new Map<string, AuthSession>();

/**
 * Sign in via Supabase signInWithPassword and return auth session with cookie.
 * Results are cached per email for the duration of the test run.
 */
export async function signIn(email: string, password: string): Promise<AuthSession> {
  const cached = sessionCache.get(email);
  if (cached) return cached;

  const supabase = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.session) {
    throw new Error(`Failed to sign in ${email}: ${error?.message ?? 'no session'}`);
  }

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

  const encoded = 'base64-' + Buffer.from(JSON.stringify(sessionObj)).toString('base64url');
  const cookie = `sb-${LOCAL_PROJECT_REF}-auth-token=${encoded}`;

  const session: AuthSession = {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    cookie,
  };

  sessionCache.set(email, session);
  return session;
}

/**
 * Get auth cookie string for a named test role.
 */
export async function getAuthCookie(role: UserRole): Promise<string> {
  const user = TEST_USERS[role];
  const session = await signIn(user.email, user.password);
  return session.cookie;
}

/**
 * Get access token for a named test role.
 */
export async function getAccessToken(role: UserRole): Promise<string> {
  const user = TEST_USERS[role];
  const session = await signIn(user.email, user.password);
  return session.accessToken;
}

/**
 * Clear session cache (call if tokens may have expired).
 */
export function clearSessionCache(): void {
  sessionCache.clear();
}
