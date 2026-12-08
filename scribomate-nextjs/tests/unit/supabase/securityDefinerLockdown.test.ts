/**
 * Every SECURITY DEFINER function created after the lockdown must be closed to
 * browser sessions in the same migration — or be on the client allowlist.
 *
 * Why this exists: SECURITY DEFINER bypasses RLS, and Supabase grants EXECUTE on
 * every new function in `public` to `anon` and `authenticated`. Together that left
 * `add_credits_to_user` callable with the public anon key, for any user and any
 * amount (found 2026-10-15, along with ~50 siblings). The lockdown migration
 * revoked them all; this guard keeps a new one from reopening the hole.
 *
 * Static on purpose: it runs in the fast lane without Docker. The proof against a
 * real database is tests/security/db-client-privileges.test.ts.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  CLIENT_CALLABLE_DEFINER_FUNCTIONS,
  CLIENT_WRITABLE_TABLES,
  LOCKDOWN_MIGRATION,
} from '../../shared/clientPrivileges';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../supabase/migrations');

interface DefinerFunction {
  name: string;
  body: string;
}

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
}

const isPublic = (schema: string | undefined) => (schema ?? 'public').toLowerCase() === 'public';

/** SECURITY DEFINER functions in `public` that a migration creates or alters. */
function definerFunctions(sqlText: string): DefinerFunction[] {
  const sql = stripComments(sqlText);
  const found: DefinerFunction[] = [];

  let consumedUpTo = 0;
  for (const match of sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?/gi)) {
    const start = match.index ?? 0;
    if (start < consumedUpTo) continue; // inside the body of the previous function
    const afterName = start + match[0].length;
    const quote = sql.slice(afterName).match(/\$(\w*)\$/);
    if (!quote || quote.index === undefined) continue;
    const bodyStart = afterName + quote.index + quote[0].length;
    const bodyEnd = sql.indexOf(quote[0], bodyStart);
    if (bodyEnd === -1) continue;
    const semicolon = sql.indexOf(';', bodyEnd + quote[0].length);
    const statementEnd = semicolon === -1 ? sql.length : semicolon;
    consumedUpTo = statementEnd;

    if (isPublic(match[1]) && /SECURITY\s+DEFINER/i.test(sql.slice(start, statementEnd))) {
      found.push({ name: match[2], body: sql.slice(bodyStart, bodyEnd) });
    }
  }

  for (const match of sql.matchAll(/ALTER\s+FUNCTION\s+(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?[^;]*SECURITY\s+DEFINER[^;]*;/gi)) {
    if (isPublic(match[1])) found.push({ name: match[2], body: '' });
  }

  return found;
}

/** True when the migration revokes EXECUTE on `name` from both client roles. */
function revokesFromClients(sqlText: string, name: string): boolean {
  const revoke = new RegExp(
    `REVOKE\\s+(?:ALL|EXECUTE)[^;]*?ON\\s+FUNCTION\\s+(?:"?public"?\\s*\\.\\s*)?"?${name}"?\\b[^;]*?FROM([^;]*);`,
    'gi'
  );
  return [...stripComments(sqlText).matchAll(revoke)].some((m) => {
    const grantees = m[1].toLowerCase();
    return /\banon\b/.test(grantees) && /\bauthenticated\b/.test(grantees);
  });
}

/** Problems in one migration, empty when it is safe. */
function lockdownViolations(sqlText: string): string[] {
  const allow = new Set<string>(CLIENT_CALLABLE_DEFINER_FUNCTIONS);
  const problems: string[] = [];
  for (const fn of definerFunctions(sqlText)) {
    if (allow.has(fn.name)) {
      if (fn.body && !/auth\.uid\(\)/.test(fn.body)) {
        problems.push(
          `${fn.name} is client-callable but its body never checks auth.uid() — SECURITY DEFINER bypasses RLS`
        );
      }
      continue;
    }
    if (!revokesFromClients(sqlText, fn.name)) {
      problems.push(
        `${fn.name} is SECURITY DEFINER but the migration does not REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated. ` +
          `Supabase exposes it to every browser otherwise. If the app calls it with a user session, add it to ` +
          `CLIENT_CALLABLE_DEFINER_FUNCTIONS in tests/shared/clientPrivileges.ts and check auth.uid() in the body.`
      );
    }
  }
  return problems;
}

const CLIENT_ROLES = new Set(['public', 'anon', 'authenticated']);
const WRITE_COMMANDS = ['INSERT', 'UPDATE', 'DELETE'] as const;

/**
 * Write policies a migration grants to browser roles on tables (or commands)
 * outside CLIENT_WRITABLE_TABLES. RLS policies decide rows only: a write policy
 * on a server-owned table is an open door however narrow its USING clause looks
 * (round 2 of 2026-10-15: usage logs deletable, Mira cards insertable).
 */
function policyViolations(sqlText: string): string[] {
  const sql = stripComments(sqlText);
  const problems: string[] = [];
  const policy = /CREATE\s+POLICY\s+"?[\w ]+?"?\s+ON\s+(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?([^;]*);/gi;

  for (const match of sql.matchAll(policy)) {
    if (!isPublic(match[1])) continue;
    const table = match[2];
    const rest = match[3];
    if (/\bAS\s+RESTRICTIVE\b/i.test(rest)) continue;

    const forMatch = rest.match(/\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i);
    const command = (forMatch?.[1] ?? 'ALL').toUpperCase();
    if (command === 'SELECT') continue;

    const toMatch = rest.match(/\bTO\s+([\w\s,"]+?)(?=\s+USING\b|\s+WITH\b|\s*$)/i);
    const roles = (toMatch?.[1] ?? 'public').split(',').map((r) => r.trim().replace(/"/g, '').toLowerCase());
    if (!roles.some((r) => CLIENT_ROLES.has(r))) continue;

    // A policy whose only condition is `false` blocks; it grants nothing.
    const using = rest.match(/\bUSING\s*\(\s*([^)]*?)\s*\)/i)?.[1]?.toLowerCase();
    const check = rest.match(/\bWITH\s+CHECK\s*\(\s*([^)]*?)\s*\)/i)?.[1]?.toLowerCase();
    if ((check ?? using) === 'false' && (using ?? check) === 'false') continue;

    const commands = command === 'ALL' ? WRITE_COMMANDS : [command as (typeof WRITE_COMMANDS)[number]];
    const allowed: readonly string[] = CLIENT_WRITABLE_TABLES[table] ?? [];
    for (const c of commands) {
      if (!allowed.includes(c)) {
        problems.push(
          `policy on ${table} lets a browser ${c} — ${table} is not in CLIENT_WRITABLE_TABLES for ${c}. ` +
            `Server-owned state is written with the service role, which needs no policy.`
        );
      }
    }
  }
  return problems;
}

describe('policyViolations — the checker itself', () => {
  it('flags a write policy for authenticated on a server-owned table', () => {
    const sql = `CREATE POLICY usage_delete ON public.bill_usage_logs FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));`;
    expect(policyViolations(sql)).toHaveLength(1);
  });

  it('reads a policy without FOR and TO as ALL for PUBLIC', () => {
    expect(policyViolations('CREATE POLICY p ON bill_usage_logs USING (true);')).toHaveLength(3);
  });

  it('accepts allow-listed tables and commands', () => {
    expect(
      policyViolations(`CREATE POLICY b ON public.cnt_books FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()));`)
    ).toEqual([]);
  });

  it('flags a command the allowlist does not grant for that table', () => {
    expect(
      policyViolations(`CREATE POLICY p ON public.user_profiles FOR DELETE TO authenticated USING (id = (SELECT auth.uid()));`)
    ).toHaveLength(1);
  });

  it('ignores SELECT, service_role-only, restrictive and USING (false) policies', () => {
    const fine = `
      CREATE POLICY s ON public.bill_usage_logs FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
      CREATE POLICY r ON public.bill_usage_logs FOR ALL TO service_role USING (true);
      CREATE POLICY x ON public.bill_usage_logs AS RESTRICTIVE FOR DELETE TO authenticated USING (false);
      CREATE POLICY z ON public.sys_jobs_export FOR UPDATE TO authenticated USING (false) WITH CHECK (false);`;
    expect(policyViolations(fine)).toEqual([]);
  });
});

describe('lockdownViolations — the checker itself', () => {
  // Without these the real-file loop below could pass by checking nothing: no
  // migration after the lockdown exists yet.
  const exposed = `
    CREATE OR REPLACE FUNCTION public.grant_free_stuff(p_user_id uuid)
    RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
    BEGIN UPDATE bill_quota_balances SET credits = credits + 1 WHERE user_id = p_user_id; END; $$;`;

  it('flags a SECURITY DEFINER function left open to clients', () => {
    expect(lockdownViolations(exposed)).toHaveLength(1);
  });

  it('accepts it once the same migration revokes it from both client roles', () => {
    const closed = `${exposed}
      REVOKE EXECUTE ON FUNCTION public.grant_free_stuff(uuid) FROM PUBLIC, anon, authenticated;`;
    expect(lockdownViolations(closed)).toEqual([]);
  });

  it('does not accept a revoke from PUBLIC alone — Supabase grants anon and authenticated explicitly', () => {
    const half = `${exposed}
      REVOKE EXECUTE ON FUNCTION public.grant_free_stuff(uuid) FROM PUBLIC;`;
    expect(lockdownViolations(half)).toHaveLength(1);
  });

  it('flags a body-first definition (AS $$ … $$ LANGUAGE … SECURITY DEFINER)', () => {
    const bodyFirst = `
      CREATE FUNCTION grant_free_stuff() RETURNS void AS $fn$ BEGIN NULL; END; $fn$
      LANGUAGE plpgsql SECURITY DEFINER;`;
    expect(lockdownViolations(bodyFirst)).toHaveLength(1);
  });

  it('flags ALTER FUNCTION … SECURITY DEFINER', () => {
    expect(lockdownViolations('ALTER FUNCTION public.grant_free_stuff(uuid) SECURITY DEFINER;')).toHaveLength(1);
  });

  it('ignores SECURITY INVOKER functions and other schemas', () => {
    const fine = `
      CREATE FUNCTION public.harmless() RETURNS int LANGUAGE sql SECURITY INVOKER AS $$ SELECT 1 $$;
      CREATE FUNCTION private.internal() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;`;
    expect(lockdownViolations(fine)).toEqual([]);
  });

  it('demands an auth.uid() check from an allow-listed function', () => {
    const name = CLIENT_CALLABLE_DEFINER_FUNCTIONS[0];
    const unchecked = `
      CREATE OR REPLACE FUNCTION public.${name}(p_user_id uuid) RETURNS int
      LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN RETURN 1; END; $$;`;
    expect(lockdownViolations(unchecked)).toHaveLength(1);
    const checked = unchecked.replace('RETURN 1;', 'IF auth.uid() <> p_user_id THEN RAISE; END IF; RETURN 1;');
    expect(lockdownViolations(checked)).toEqual([]);
  });
});

describe('migrations after the lockdown', () => {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

  it('the lockdown migration exists', () => {
    expect(files).toContain(LOCKDOWN_MIGRATION);
  });

  it('close every new SECURITY DEFINER function to browser sessions', () => {
    const later = files.filter((f) => f > LOCKDOWN_MIGRATION);
    const problems = later.flatMap((file) =>
      lockdownViolations(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')).map((p) => `${file}: ${p}`)
    );
    expect(problems).toEqual([]);
  });

  it('grant browser roles write policies only on allow-listed tables', () => {
    const later = files.filter((f) => f > LOCKDOWN_MIGRATION);
    const problems = later.flatMap((file) =>
      policyViolations(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')).map((p) => `${file}: ${p}`)
    );
    expect(problems).toEqual([]);
  });
});
