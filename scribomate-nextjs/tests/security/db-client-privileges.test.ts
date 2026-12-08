// tests/security/db-client-privileges.test.ts
//
// What a browser session can do in the database directly — bypassing every API
// route — with nothing but the public anon key and its own login.
//
// Found 2026-10-15: RLS was in place and still let through
//   - add_credits_to_user: SECURITY DEFINER, no caller check, EXECUTE granted to
//     anon → any credit amount for any user, logged in or not
//   - user_profiles: the update policy limits the ROW, not the column → a user
//     could set its own `role` to 'admin' (requireAdmin reads that column)
//   - bill_quota_balances: own row deletable and re-insertable with any value
//   - aud_tos_acceptances: insert policy WITH CHECK (true) → consent records
//     forgeable for anyone
//   - ~50 SECURITY DEFINER functions callable by anon, e.g. gdpr_export_user_data
//
// Every attack is asserted twice: the request must fail, AND the database —
// read back over a different path (psql, not PostgREST) — must be unchanged.
// "The call returned an error" alone would also pass if the write landed first.
//
// Needs local Supabase only (Docker); no dev server.
// Run: npm run test:security:api -- tests/security/db-client-privileges.test.ts

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execLocalSQL, queryLocalDB, countLocalDB } from './helpers/db';
import { createTempUser, LOCAL_ANON_KEY, LOCAL_SUPABASE_URL, type TempUser } from './helpers/temp-user';
import { getAccessToken, TEST_BOOKS } from './helpers/auth';
import {
  CLIENT_CALLABLE_DEFINER_FUNCTIONS,
  CLIENT_FORBIDDEN_EXPORT_TYPES,
  CLIENT_WRITABLE_PROFILE_COLUMNS,
  CLIENT_WRITABLE_TABLES,
} from '../shared/clientPrivileges';

const PERMISSION_DENIED = '42501';

// execLocalSQL goes through cmd.exe on Windows, which cuts a command line at the
// first newline without an error — a multi-line query would arrive truncated.
const oneLine = (query: string) => query.replace(/\s+/g, ' ').trim();

function clientFor(accessToken?: string): SupabaseClient {
  return createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  });
}

const credits = (userId: string) =>
  Number(execLocalSQL(`SELECT coalesce(sum(credits), 0) FROM bill_quota_balances WHERE user_id = '${userId}'`));
const balanceRows = (userId: string) => countLocalDB('bill_quota_balances', `user_id = '${userId}'`);
const profileValue = (userId: string, column: string) =>
  execLocalSQL(`SELECT ${column}::text FROM user_profiles WHERE id = '${userId}'`);

let attacker: TempUser;
let victim: TempUser;
let asAttacker: SupabaseClient;
const asAnon = clientFor();

beforeAll(async () => {
  const stamp = Date.now();
  attacker = await createTempUser(`sec-attacker-${stamp}@scribomate.test`);
  victim = await createTempUser(`sec-victim-${stamp}@scribomate.test`);
  asAttacker = clientFor(attacker.accessToken);
});

afterAll(() => {
  for (const user of [attacker, victim]) {
    if (!user) continue;
    // The ledger and the consent log outlive the user (FK SET NULL) — remove them
    // first so a run leaves no orphans behind in the dev database.
    // Usage logs reference ledger rows, so they go first. In a red run the
    // attacks below really land, so their rows are swept here too.
    execLocalSQL(`DELETE FROM bill_usage_logs WHERE user_id = '${user.id}'`);
    execLocalSQL(`DELETE FROM bill_credit_ledger WHERE user_id = '${user.id}'`);
    execLocalSQL(`DELETE FROM aud_tos_acceptances WHERE user_id = '${user.id}'`);
    execLocalSQL(`DELETE FROM sys_jobs_export WHERE user_id = '${user.id}'`);
    execLocalSQL(`DELETE FROM user_mira_cards WHERE user_id = '${user.id}'`);
    execLocalSQL(`DELETE FROM cnt_books WHERE user_id = '${user.id}'`);
    user.cleanup();
  }
});

// ---------------------------------------------------------------------------
// The grants themselves — fail-closed allowlists from tests/shared
// ---------------------------------------------------------------------------

describe('database grants', () => {
  const definerFunctionsFor = (role: string) =>
    queryLocalDB<{ name: string }>(oneLine(`SELECT DISTINCT p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef AND has_function_privilege('${role}', p.oid, 'EXECUTE')
       ORDER BY 1`)).map((r) => r.name);

  it('anon can execute no SECURITY DEFINER function', () => {
    expect(definerFunctionsFor('anon')).toEqual([]);
  });

  it('authenticated can execute exactly the allow-listed SECURITY DEFINER functions', () => {
    expect(definerFunctionsFor('authenticated')).toEqual([...CLIENT_CALLABLE_DEFINER_FUNCTIONS].sort());
  });

  it('every allow-listed function checks the caller itself', () => {
    const unchecked = queryLocalDB<{ name: string }>(oneLine(`SELECT p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef
         AND p.proname IN (${CLIENT_CALLABLE_DEFINER_FUNCTIONS.map((f) => `'${f}'`).join(',')})
         AND p.prosrc !~ 'auth\\.uid\\(\\)'`)
    );
    expect(unchecked).toEqual([]);
  });

  it('the server keeps every SECURITY DEFINER function', () => {
    // Revoking too broadly would break the app silently: server code calls these
    // through the service client and would only fail at runtime.
    const missing = queryLocalDB<{ fn: string }>(oneLine(`SELECT p.oid::regprocedure::text AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')`));
    expect(missing).toEqual([]);
  });

  it('a user session may update exactly the allow-listed profile columns, anon none', () => {
    const updatable = (role: string) =>
      queryLocalDB<{ col: string }>(oneLine(`SELECT attname AS col FROM pg_attribute
         WHERE attrelid = 'public.user_profiles'::regclass AND attnum > 0 AND NOT attisdropped
           AND has_column_privilege('${role}', 'public.user_profiles', attname, 'UPDATE')
         ORDER BY 1`)).map((r) => r.col);

    expect(updatable('authenticated')).toEqual([...CLIENT_WRITABLE_PROFILE_COLUMNS].sort());
    expect(updatable('anon')).toEqual([]);
  });

  it('a user session may write exactly the allow-listed tables, anon none', () => {
    // Effective write = the privilege (table- or column-level) AND, under RLS, a
    // permissive policy for the command that is not literally `false`. Either
    // half alone would pass a table nobody can actually write, or miss one that
    // RLS left wide open.
    const writable = (role: string) =>
      queryLocalDB<{ w: string }>(oneLine(`
        SELECT c.relname || ':' || want AS w
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN unnest(ARRAY['INSERT', 'UPDATE', 'DELETE']) AS want
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
          AND CASE WHEN want = 'DELETE' THEN has_table_privilege('${role}', c.oid, 'DELETE')
                   ELSE has_any_column_privilege('${role}', c.oid, want) END
          AND (NOT c.relrowsecurity OR EXISTS (
            SELECT 1 FROM pg_policies p
            WHERE p.schemaname = 'public' AND p.tablename = c.relname
              AND (p.cmd = want OR p.cmd = 'ALL') AND p.permissive = 'PERMISSIVE'
              AND p.roles && ARRAY['${role}', 'public']::name[]
              AND coalesce(CASE WHEN want = 'INSERT' THEN coalesce(p.with_check, p.qual) ELSE p.qual END, 'true') <> 'false'))
        ORDER BY 1`)).map((r) => r.w);
    // (The alias is `want`, not `cmd`: pg_policies has a `cmd` column, and inside
    // the subquery an unqualified `cmd` silently meant the policy's own — every
    // table matched. Measured 2026-10-15. And an ALL policy without WITH CHECK
    // checks inserts against its USING clause — hence the inner coalesce.)

    const expected = Object.entries(CLIENT_WRITABLE_TABLES)
      .flatMap(([table, cmds]) => cmds.map((cmd) => `${table}:${cmd}`))
      .sort();
    expect(writable('authenticated')).toEqual(expected);
    expect(writable('anon')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// What an attacker would actually send
// ---------------------------------------------------------------------------

describe('attacks through PostgREST', () => {
  it('anon cannot mint credits for any user', async () => {
    const before = credits(victim.id);

    const { error } = await asAnon.rpc('add_credits_to_user', {
      p_user_id: victim.id,
      p_credits_amount: 1_000_000,
      p_ledger_type: 'purchase',
    });

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(credits(victim.id)).toBe(before);
  });

  it('a user cannot mint credits for itself', async () => {
    const before = credits(attacker.id);

    const { error } = await asAttacker.rpc('add_credits_to_user', {
      p_user_id: attacker.id,
      p_credits_amount: 1_000_000,
      p_ledger_type: 'purchase',
    });

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(credits(attacker.id)).toBe(before);
  });

  it('anon cannot export another user’s personal data', async () => {
    const { data, error } = await asAnon.rpc('gdpr_export_user_data', { p_user_id: victim.id });

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(data).toBeNull();
  });

  it('a user cannot make itself admin', async () => {
    const { error } = await asAttacker.from('user_profiles').update({ role: 'admin' }).eq('id', attacker.id);

    expect(error).not.toBeNull();
    expect(profileValue(attacker.id, 'role')).toBe('user');
  });

  // Each value is valid for its column (check constraint / FK), so a rejection
  // can only come from the missing privilege, never from the data.
  it.each([
    ['account_status', 'pending', 'approved'],
    ['tier', 'unregistered', 'registered'],
    ['mira_dust', 999_999, '0'],
    ['tos_termination_effective_at', '2099-01-01T00:00:00Z', null],
  ] as const)('a user cannot change its own %s', async (column, value, expected) => {
    const before = profileValue(attacker.id, column);
    expect(before).toBe(expected ?? '');

    const { error } = await asAttacker
      .from('user_profiles')
      .update({ [column]: value })
      .eq('id', attacker.id);

    expect(error).not.toBeNull();
    expect(profileValue(attacker.id, column)).toBe(before);
  });

  it('a user cannot change the email that order confirmations go to', async () => {
    const { error } = await asAttacker
      .from('user_profiles')
      .update({ email: 'someone-else@example.test' })
      .eq('id', attacker.id);

    expect(error).not.toBeNull();
    expect(profileValue(attacker.id, 'email')).toBe(attacker.email);
  });

  it('a user cannot delete its balance row', async () => {
    const before = balanceRows(attacker.id);
    expect(before).toBe(1);

    const { error } = await asAttacker.from('bill_quota_balances').delete().eq('user_id', attacker.id);

    expect(error).not.toBeNull();
    expect(balanceRows(attacker.id)).toBe(before);
  });

  it('a user cannot insert a balance row of its own choosing', async () => {
    const before = balanceRows(attacker.id);

    const { error } = await asAttacker.from('bill_quota_balances').insert({
      user_id: attacker.id,
      tier: 'registered',
      credits: 1_000_000,
      period_start_date: '2099-01-01',
      period_end_date: '2099-02-01',
    });

    expect(error).not.toBeNull();
    expect(balanceRows(attacker.id)).toBe(before);
  });

  it('a user cannot forge a terms acceptance for someone else', async () => {
    const { error } = await asAttacker.from('aud_tos_acceptances').insert({
      user_id: victim.id,
      email_at_acceptance: victim.email,
      tos_version: 'forged',
    });

    expect(error).not.toBeNull();
    expect(countLocalDB('aud_tos_acceptances', `user_id = '${victim.id}' AND tos_version = 'forged'`)).toBe(0);
  });

  it('a user cannot delete its own usage logs — billing evidence', async () => {
    execLocalSQL(
      `INSERT INTO bill_usage_logs (user_id, provider, endpoint) VALUES ('${attacker.id}', 'test', '/test/usage-evidence')`
    );
    const before = countLocalDB('bill_usage_logs', `user_id = '${attacker.id}'`);
    expect(before).toBe(1);

    const { error } = await asAttacker.from('bill_usage_logs').delete().eq('user_id', attacker.id);

    expect(error).not.toBeNull();
    expect(countLocalDB('bill_usage_logs', `user_id = '${attacker.id}'`)).toBe(before);
  });

  it('a user cannot write usage logs of its own choosing', async () => {
    const before = countLocalDB('bill_usage_logs', `user_id = '${attacker.id}'`);

    const { error } = await asAttacker
      .from('bill_usage_logs')
      .insert({ user_id: attacker.id, provider: 'forged', endpoint: '/forged' });

    expect(error).not.toBeNull();
    expect(countLocalDB('bill_usage_logs', `user_id = '${attacker.id}'`)).toBe(before);
  });

  it('a user cannot grant itself Mira cards past the pack RPCs', async () => {
    const { error } = await asAttacker
      .from('user_mira_cards')
      .insert({ user_id: attacker.id, card_id: 'hero-dragon-borian', source: 'pack', upgrade_level: 3 });

    expect(error).not.toBeNull();
    expect(countLocalDB('user_mira_cards', `user_id = '${attacker.id}'`)).toBe(0);
  });

  it.each(CLIENT_FORBIDDEN_EXPORT_TYPES)(
    'a user cannot put a %s entry into every user’s picker',
    async (exportType) => {
      const { error } = await asAttacker.from('sys_jobs_export').insert({
        user_id: attacker.id,
        export_type: exportType,
        status: 'COMPLETED',
        metadata: { audioAsset: { displayName: 'forged', storagePath: 'x.mp3', category: 'x', source: 'uploaded' } },
      });

      expect(error).not.toBeNull();
      expect(countLocalDB('sys_jobs_export', `user_id = '${attacker.id}' AND export_type = '${exportType}'`)).toBe(0);
    }
  );

  it('a user cannot attach an export job to someone else’s book', async () => {
    // A COMPLETED section-audio row on a channel book is readable by everyone
    // (sys_jobs_export_select_public_audio) — on someone else's book it would be
    // audio the owner never made.
    const { error } = await asAttacker.from('sys_jobs_export').insert({
      user_id: attacker.id,
      book_id: TEST_BOOKS.approvedBook,
      export_type: 'section-audio',
      status: 'COMPLETED',
    });

    expect(error).not.toBeNull();
    expect(countLocalDB('sys_jobs_export', `book_id = '${TEST_BOOKS.approvedBook}' AND user_id = '${attacker.id}'`)).toBe(0);
  });

  it('a user cannot read section stats of a book it cannot see', async () => {
    // Precondition: the book is private. Were it on a public channel, RLS would
    // rightly show it and this test would prove nothing.
    expect(countLocalDB('cms_channel_books', `book_id = '${TEST_BOOKS.approvedBook}'`)).toBe(0);

    const { data, error } = await asAttacker.rpc('get_book_section_stats', {
      p_book_ids: [TEST_BOOKS.approvedBook],
    });

    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// What the app still needs — the lockdown must not break these
// ---------------------------------------------------------------------------

describe('legitimate user-session writes still work', () => {
  it('stores the kid name and age (mira-cards/kid-info)', async () => {
    const { error } = await asAttacker
      .from('user_profiles')
      .update({ last_kid_name: 'Mila', last_kid_age: 5 })
      .eq('id', attacker.id);

    expect(error).toBeNull();
    expect(profileValue(attacker.id, 'last_kid_name')).toBe('Mila');
  });

  it('stores OAuth tokens (auth/oauth/sync-tokens)', async () => {
    const { error } = await asAttacker
      .from('user_profiles')
      .update({ oauth_tokens: {}, oauth_tokens_updated_at: new Date().toISOString() })
      .eq('id', attacker.id);

    expect(error).toBeNull();
  });

  it('reads its own credits per book', async () => {
    const { error } = await asAttacker.rpc('get_credits_by_book', { p_user_id: attacker.id });
    expect(error).toBeNull();
  });

  it('runs the Mira card RPCs for itself', async () => {
    const grant = await asAttacker.rpc('rpc_mira_grant_starter_pack', { p_user_id: attacker.id });
    expect(grant.error).toBeNull();

    // Business rules may refuse these; only a missing privilege is a failure here.
    const open = await asAttacker.rpc('rpc_mira_open_daily_pack', { p_user_id: attacker.id });
    expect(open.error?.code).not.toBe(PERMISSION_DENIED);
    const upgrade = await asAttacker.rpc('rpc_mira_upgrade_card', {
      p_user_id: attacker.id,
      p_card_id: 'hero-mole-mortimer',
      p_upgrade_flag: 1,
    });
    expect(upgrade.error?.code).not.toBe(PERMISSION_DENIED);
  });

  it('creates an export job for its own book (ExportJobOrchestrator inserts with the user session)', async () => {
    const ownBook = execLocalSQL(
      `INSERT INTO cnt_books (user_id, title) VALUES ('${attacker.id}', 'Own export book') RETURNING id`
    ).split('\n')[0].trim();

    const { error } = await asAttacker.from('sys_jobs_export').insert({
      user_id: attacker.id,
      book_id: ownBook,
      export_type: 'pdf',
      status: 'PENDING',
    });

    expect(error).toBeNull();
    expect(countLocalDB('sys_jobs_export', `book_id = '${ownBook}' AND export_type = 'pdf'`)).toBe(1);
  });

  it('reads section stats of its own book', async () => {
    const owner = clientFor(await getAccessToken('approved'));

    const { data, error } = await owner.rpc('get_book_section_stats', {
      p_book_ids: [TEST_BOOKS.approvedBook],
    });

    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });
});

// Last on purpose: before the fix this deletes the attacker's profile, and every
// test above needs it.
describe('account deletion only through the API', () => {
  it('a user cannot delete its profile row directly', async () => {
    // A raw delete skips what /api/users/account/delete enforces: the open-refund
    // block, anonymising legal records, revoking the Google token.
    const { error } = await asAttacker.from('user_profiles').delete().eq('id', attacker.id);

    expect(error).not.toBeNull();
    expect(countLocalDB('user_profiles', `id = '${attacker.id}'`)).toBe(1);
  });
});
