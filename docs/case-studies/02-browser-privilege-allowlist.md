# 2. RLS was on everywhere, and a browser could still mint credits

| | |
|---|---|
| **Area** | Postgres privileges, Supabase PostgREST, `SECURITY DEFINER` |
| **When** | October 2026, found in a self-audit before any external user had signed up; two lockdown migrations on the same day |
| **Code** | [`20261015120000_lock_down_client_privileges.sql`](../../scribomate-nextjs/supabase/migrations/20261015120000_lock_down_client_privileges.sql), [`20261015180000_lock_down_client_tables.sql`](../../scribomate-nextjs/supabase/migrations/20261015180000_lock_down_client_tables.sql), [`tests/shared/clientPrivileges.ts`](../../scribomate-nextjs/tests/shared/clientPrivileges.ts) |
| **Tests** | [`tests/unit/supabase/securityDefinerLockdown.test.ts`](../../scribomate-nextjs/tests/unit/supabase/securityDefinerLockdown.test.ts) (static), [`tests/security/db-client-privileges.test.ts`](../../scribomate-nextjs/tests/security/db-client-privileges.test.ts) (live), overview in [`tests/security/OVERVIEW.md`](../../scribomate-nextjs/tests/security/OVERVIEW.md) |

## Context

Supabase exposes the database to the browser through PostgREST. The browser holds the public anon key
and, once signed in, a user JWT; with those it can call any table or function it has privileges on,
without going through a single API route. Scribomate used row-level security on every table and kept
everything involving money or other users behind server routes. The working assumption was: RLS is on,
so the browser can only touch its own rows.

## Problem

The audit started with a narrow question: can the free starter credits be abused? Answered from the
browser's point of view, with nothing but the anon key, the answer was worse than expected. Five holes,
none of them a broken RLS policy in the narrow sense. (The service was publicly reachable at the time, but
it never had external users: every production account belonged to the developer.)

1. **Definer functions were public.** Supabase grants `EXECUTE` on every new function in `public` to the
   `anon` and `authenticated` roles. A `SECURITY DEFINER` function runs as its owner and bypasses RLS.
   About 50 such functions were callable from the browser, among them `add_credits_to_user` (any
   amount, any user, no caller check), a GDPR export that took any user ID, the partner payout and the
   credit refund.
2. **Policies restrict rows, not columns.** The update policy on `user_profiles` was `id = auth.uid()`,
   which allows every column of one's own row, including `role`. The admin check reads exactly that
   column, so any user could promote themselves to admin, approve their own waitlisted account, or change
   the address order confirmations are sent to.
3. **The balance row** could be deleted and re-inserted with any value.
4. **Consent records** had an insert policy `WITH CHECK (true)`: consent could be forged for anyone.
5. **Profile deletion** was possible directly, past the account-deletion route and everything it does.

A second pass the same day found server-owned tables whose policies allowed the user's own rows, which
was exactly the problem: a user could delete their own usage records, write Mira cards at any level
past the pack functions, and create export rows of the shared audio-asset type that every user's sound
picker lists.

## Investigation

Every attack was first written as a test against the local database and watched fail: 17 red cases
before the first migration, 7 more before the second.

Two findings shaped the fix more than the holes themselves:

- **Count the legitimate writers before revoking.** Seven places in the code write `user_profiles`; only
  two of them use the user's session (saving the child's name and age for Mira Cards, and syncing OAuth
  tokens). For export jobs, the first assumption was that every creator uses the server client. It was
  wrong: `ExportJobOrchestrator` creates every PDF, EPUB and audio job with the user session. Revoking the
  insert would have broken every export; the policy was tightened instead (own books only, never the
  shared asset types).
- **A catalog query can lie.** The first draft of the "which tables can a browser write?" query reported
  118 writable entries instead of 51. An unqualified `cmd` inside a subquery bound to `pg_policies`' own
  `cmd` column, so the comparison was always true. A green run of that query would have proven nothing;
  it was caught only because the number looked wrong.

## Fix

Both migrations are fail-closed: revoke everything, then grant back an explicit list.

- `EXECUTE` on every `SECURITY DEFINER` function revoked from `PUBLIC`, `anon` and `authenticated`.
  Four functions that the app calls with a user session, and that compare `auth.uid()` with their user
  argument themselves, are granted back (the credit-by-book report and three Mira Cards pack functions).
  One function that returned statistics for any book became `SECURITY INVOKER`.
- `user_profiles`: table-level `UPDATE` replaced by column grants on the four columns the app writes with
  a user session. `role`, account status, tier, e-mail and the in-game currency are server-only.
- Balance, ledger, usage-log, consent and card tables: no browser writes at all.
- Application side, found in the same sweep: a subscription-upgrade route that would have granted tier and
  credits without payment, unreachable only because it queried a column that did not exist, was deleted.

## Guard that keeps it fixed

The allowlist lives in one file, [`tests/shared/clientPrivileges.ts`](../../scribomate-nextjs/tests/shared/clientPrivileges.ts),
and two tests read it, so they cannot drift apart:

- **Static, fast lane, no Docker.** `securityDefinerLockdown.test.ts` parses every migration after the
  lockdown. A new `SECURITY DEFINER` function must revoke `EXECUTE` from `anon` and `authenticated` in the
  same file or be on the allowlist; a new write policy on a table outside `CLIENT_WRITABLE_TABLES` fails.
- **Live, against the local database.** `db-client-privileges.test.ts` (32 cases at the end) compares the
  real grants with the allowlist, derives the effective set of browser-writable tables (privilege *and* a
  permissive policy that is not `false`) and compares that too. Then it replays every attack through
  PostgREST and asserts twice: the request fails, **and** the data, read back through `psql` instead of
  the API that was attacked, is unchanged.
- **Positive controls.** The same suite proves that the writes the app still needs (the two profile
  writers, an export job for one's own book) keep working. A lockdown that breaks the app would otherwise
  only be noticed by users.

The security suite stood at 173 of 173 after the second round.

## Lesson

"Is RLS enabled?" is the wrong question. The right one is: what can a browser session with the anon key do
directly against PostgREST, past every API route? Policies decide rows; only column grants decide columns;
only `EXECUTE` decides definer functions. Before taking a privilege away, count who legitimately uses it.
And check a security query against a case you know is bad: a query that always says "fine" looks exactly
like a secure system.
