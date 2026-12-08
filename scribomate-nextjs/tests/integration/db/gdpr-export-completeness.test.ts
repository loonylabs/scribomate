/**
 * The Art. 15 export has to cover every table that holds data about a person.
 *
 * It enumerates them one key at a time, so a new table is included only if
 * somebody remembers to add it — and forgetting produces the worst possible
 * failure: an incomplete export that looks exactly like a complete one. This
 * caught bill_refund_requests, which was missing for a day.
 *
 * The list below is the claim, and it is deliberately explicit rather than
 * derived: a test that computes the expectation from the same source as the
 * implementation would agree with any mistake.
 */

import { describe, it, expect, afterAll, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';
import { execLocalSQLPiped } from '../../e2e/helpers/db-helper';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

/** Every section the export must contain. Extend when a table is added. */
const REQUIRED_KEYS = [
  'export_meta',
  'profile',
  'preferences',
  // Content
  'books',
  'book_sections',
  'book_entities',
  'worlds',
  'entities',
  'series',
  'series_episodes',
  'collections',
  'collection_items',
  'adventures',
  // User state
  'adventure_sessions',
  'book_positions',
  'whiteboard_sessions',
  'ai_assistant_sessions',
  'judy_interactions',
  'judy_rules_cache',
  'mira_cards',
  'mira_dust_log',
  'mira_pack_history',
  // Billing and contracts
  'tos_acceptances',
  'credit_purchases',
  'refund_requests',
  'credit_ledger',
  'quota_balances',
  'usage_logs',
  'coupon_usages',
  'coupon_codes_owned',
  'referral_rewards',
  'partner_account',
  // Jobs
  'export_jobs',
  'llm_jobs',
  'pipeline_jobs',
] as const;

let admin: SupabaseClient;
let liveDb = false;
let testUser: EphemeralTestUser | undefined;
let userId = '';

vi.setConfig({ testTimeout: 20000 });

// Probed at module level — describe.skipIf is evaluated during collection.
let reachable = false;
try {
  admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, { auth: { persistSession: false } });
  const { error } = await admin.from('user_profiles').select('id', { head: true }).limit(1);
  reachable = !error;
} catch {
  reachable = false;
}

// A user of this suite's own, with OAuth tokens on the profile so the "never
// exports OAuth tokens" case has something to leak. The first profile found
// could be another suite's throwaway user, deleted mid-run. Outside the try:
// with the database up, a user that cannot be created must fail the file.
if (reachable) {
  testUser = createEphemeralTestUser('gdpr-export', 0);
  userId = testUser.id;
  // Piped, not passed as an argument: the JSON's quotes would need shell escaping.
  execLocalSQLPiped(
    `UPDATE public.user_profiles SET oauth_tokens = '{"google": {"access_token": "must-not-leak"}}'::jsonb WHERE id = '${userId}';`
  );
  liveDb = true;
}

afterAll(() => {
  testUser?.cleanup();
});

describe.skipIf(!liveDb)('gdpr_export_user_data', () => {
  it('contains every section a data subject is entitled to', async () => {
    const { data, error } = await admin.rpc('gdpr_export_user_data', { p_user_id: userId });

    expect(error).toBeNull();
    const exported = data as Record<string, unknown>;

    const missing = REQUIRED_KEYS.filter((key) => !(key in exported));
    expect(missing).toEqual([]);
  });

  it('includes refund requests — the table that was missing', async () => {
    const { data } = await admin.rpc('gdpr_export_user_data', { p_user_id: userId });
    const exported = data as Record<string, unknown>;

    expect(Array.isArray(exported.refund_requests)).toBe(true);
  });

  it('never exports OAuth tokens', async () => {
    // The profile row carries them; the export strips them on purpose.
    const { data } = await admin.rpc('gdpr_export_user_data', { p_user_id: userId });
    const exported = data as { profile: Record<string, unknown> | null };

    // The suite's user has a profile carrying tokens; a missing profile would
    // let this case pass on nothing.
    expect(exported.profile).toBeTruthy();
    expect(exported.profile).not.toHaveProperty('oauth_tokens');
    expect(JSON.stringify(exported)).not.toContain('must-not-leak');
  });
});
