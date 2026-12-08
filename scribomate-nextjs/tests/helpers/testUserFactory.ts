/**
 * Test User Helper (R42 / lj04)
 *
 * Provides access to a registered test user for integration/security tests.
 *
 * Originally this module created ephemeral users via the Auth Admin API,
 * but the local Supabase setup uses ES256 JWT keys (GOTRUE_JWT_KEYS) which
 * makes synthesizing valid Service-Role JWTs in test code impractical.
 *
 * What works instead: `createEphemeralTestUser` inserts the user by direct SQL,
 * the way supabase/seed.sql does, and removes it afterwards. (Until 2026-10-15
 * the suites borrowed the first registered user — the developer's account — and
 * reset its balance; see that function for why that broke.)
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHmac } from 'node:crypto';
import { execLocalSQL, execLocalSQLPiped } from '../e2e/helpers/db-helper';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_JWT_SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';

/** HS256 service-role JWT for direct PostgREST use (bypasses RLS). */
function signServiceRoleJwt(): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: 'supabase',
    role: 'service_role',
    iat: now,
    exp: now + 3600,
  };
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const message = `${enc(header)}.${enc(payload)}`;
  const sig = createHmac('sha256', LOCAL_JWT_SECRET).update(message).digest('base64url');
  return `${message}.${sig}`;
}

/** Demo Supabase Service-Role key (works for PostgREST, not for `auth.admin.*`). */
const DEMO_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

function admin(): SupabaseClient {
  // Prefer the demo Service-Role key — it's stable, signed with the demo
  // JWT_SECRET, and accepted by PostgREST. Fall back to a hand-signed JWT
  // for setups where the demo key was rotated.
  const key = DEMO_SERVICE_KEY || signServiceRoleJwt();
  return createClient(LOCAL_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface EphemeralTestUser {
  id: string;
  /** Removes the user and every row the tests left behind. */
  cleanup: () => void;
}

/**
 * A user of its own for one test file, with a known balance.
 *
 * The DB suites used to share "the first registered user" of the local DB —
 * which is the developer's own account. Vitest runs files in parallel, so one
 * file snapshotted a balance another had just changed: results flipped from run
 * to run, and the developer's balance was left at 1,000 instead of 999,127
 * (measured 2026-10-15).
 *
 * Created by direct SQL, like supabase/seed.sql — the Auth Admin API is out (see
 * the header). The handle_new_user / handle_new_profile triggers add the profile
 * and an active balance row. Needs Docker, so call it only behind
 * RUN_LOCAL_DB_TESTS.
 */
export function createEphemeralTestUser(label: string, credits: number): EphemeralTestUser {
  const id = execLocalSQL('SELECT gen_random_uuid()').trim();
  const email = `${label}-${id.slice(0, 8)}@scribomate.test`;

  execLocalSQLPiped(`
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      is_sso_user, is_anonymous
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', '${id}', 'authenticated', 'authenticated',
      '${email}', '', NOW(),
      '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, NULL, NOW(), NOW(),
      '', '', '', '', false, false
    );
    UPDATE public.user_profiles SET account_status = 'approved' WHERE id = '${id}';
    UPDATE public.bill_quota_balances SET credits = ${credits}, reserved_credits = 0 WHERE user_id = '${id}';
  `);

  const activeRows = execLocalSQL(
    `SELECT count(*) FROM public.bill_quota_balances WHERE user_id = '${id}' AND credits = ${credits} AND period_end_date >= current_date`
  );
  if (activeRows !== '1') {
    throw new Error(`Ephemeral test user ${id} has ${activeRows} active balance rows with ${credits} credits, expected 1`);
  }

  return {
    id,
    cleanup: () => {
      // Usage logs reference ledger rows, and neither cascades with the user —
      // delete them first so a run leaves nothing in the developer's database.
      execLocalSQLPiped(`
        DELETE FROM public.bill_usage_logs WHERE user_id = '${id}';
        DELETE FROM public.bill_credit_ledger WHERE user_id = '${id}';
        DELETE FROM public.sys_jobs_llm WHERE user_id = '${id}';
        DELETE FROM public.sys_jobs_pipeline WHERE user_id = '${id}';
        DELETE FROM auth.users WHERE id = '${id}';
      `);
    },
  };
}

/**
 * Snapshot the user's balance, run the body, then restore the snapshot.
 * Use this to isolate tests on a shared existing user.
 */
export async function withSnapshotBalance<T>(
  userId: string,
  body: () => Promise<T>
): Promise<T> {
  const before = await fetchBalance(userId);
  try {
    return await body();
  } finally {
    await topupCredits(userId, before.credits);
    // Always reset reserved_credits — leak-protection
    const supabase = admin();
    await supabase
      .from('bill_quota_balances')
      .update({ reserved_credits: 0 })
      .eq('user_id', userId)
      .gte('period_end_date', new Date().toISOString().split('T')[0]);
  }
}

/** Set the user's credit balance to an absolute value. */
export async function topupCredits(userId: string, credits: number): Promise<void> {
  const supabase = admin();
  await supabase
    .from('bill_quota_balances')
    .update({ credits, reserved_credits: 0 })
    .eq('user_id', userId)
    .gte('period_end_date', new Date().toISOString().split('T')[0]);
}

/** Read the user's current balance (credits + reserved_credits). */
export async function fetchBalance(userId: string): Promise<{ credits: number; reserved_credits: number }> {
  const supabase = admin();
  const { data } = await supabase
    .from('bill_quota_balances')
    .select('credits, reserved_credits')
    .eq('user_id', userId)
    .gte('period_end_date', new Date().toISOString().split('T')[0])
    .single();
  return data ?? { credits: 0, reserved_credits: 0 };
}

/**
 * Asserts that no reservation has been left behind — useful in afterEach
 * to detect leaks.
 */
export async function assertNoReservedCredits(userId: string): Promise<void> {
  const balance = await fetchBalance(userId);
  if (balance.reserved_credits !== 0) {
    throw new Error(
      `Reservation leak detected for user ${userId}: reserved_credits=${balance.reserved_credits}`
    );
  }
}

/** Probe whether a local Supabase is reachable (used to skip tests gracefully in CI). */
export async function localSupabaseReachable(): Promise<boolean> {
  try {
    const supabase = admin();
    const { error } = await supabase
      .from('bill_quota_balances')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    return !error;
  } catch {
    return false;
  }
}
