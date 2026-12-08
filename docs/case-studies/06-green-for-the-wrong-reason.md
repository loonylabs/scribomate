# 6. Tests that were green for the wrong reason

| | |
|---|---|
| **Area** | Test validity: hosts, cookies, environment files |
| **When** | August 2026 (end-to-end security suite), December 2026 (a unit test, found while preparing this repository), July to October 2026 (the test runner) |
| **Code** | [`tests/e2e/fixtures/local-auth.fixture.ts`](../../scribomate-nextjs/tests/e2e/fixtures/local-auth.fixture.ts), [`tests/e2e/security/beta-guard.spec.ts`](../../scribomate-nextjs/tests/e2e/security/beta-guard.spec.ts), [`playwright.config.ts`](../../scribomate-nextjs/playwright.config.ts), [`tests/setup.ts`](../../scribomate-nextjs/tests/setup.ts), [`ExportJobOrchestrator.ts`](../../scribomate-nextjs/src/lib/services/exports/ExportJobOrchestrator.ts), [`scripts/test-summary.js`](../../scribomate-nextjs/scripts/test-summary.js) |
| **Tests** | [`tests/e2e/security/`](../../scribomate-nextjs/tests/e2e/security/), [`tests/api/exports/initiate.test.ts`](../../scribomate-nextjs/tests/api/exports/initiate.test.ts), [`tests/unit/scripts/test-summary-format.test.ts`](../../scribomate-nextjs/tests/unit/scripts/test-summary-format.test.ts) |

Two incidents with one cause: the environment a test ran in was not the one its author assumed, and
nothing made the difference visible.

## Incident A: a security suite that tested an anonymous visitor

### Context

The Playwright security specs sign in seeded test users by planting a Supabase session cookie, then
visit protected pages as an admin, an approved user and a user still on the waitlist. The dev server
binds to `localhost`, and `playwright.config.ts` points the base URL at `http://localhost:3000`.

### Problem

The fixture scoped the cookie to `127.0.0.1`. To a browser that is a different host from `localhost`, so
the cookie was never sent. Every "signed-in" page in the suite was in fact an anonymous visit that ended
on the public home page. Specs that asserted the *absence* of something ("no waitlist screen on the book
creator") passed there too, because the home page shows no waitlist screen either. Three other specs
hardcoded `http://127.0.0.1:3000` and died on connection refused before asserting anything.

The suite had been in this state for days after an earlier host fix that changed some files but not
all, and nobody noticed, because the cases that should have failed were the ones that could not.

### Investigation

The effect was measured by removing the fix again: with the old fixture 15 specs passed and 21 failed;
with the cookie on the right host, 33 passed and 14 failed; after the host fix in the remaining specs,
42 passed and 4 failed. Reading the remaining failures turned up three more test defects: English
strings expected in an app whose default language is German, a selector matching both the desktop and the
mobile header, and a protected route that had been deleted months earlier, so the test asserted a login
screen against a 404.

### Fix

The cookie is planted on the host the tests visit, and specs use relative paths so the base URL decides.
The guard spec was rewritten around what the two gates actually do: assert **where the user lands** and
which status an API call returns, not the absence of a text. The four remaining failures were listed as
open in the commit, each needing its own look.

## Incident B: a unit test that only passed on the author's machine

### Context

[`tests/setup.ts`](../../scribomate-nextjs/tests/setup.ts) loads `.env.local` into every Vitest run, so
integration tests can find their keys. The export orchestrator checks that the user's Google Drive token
is usable, and blocks the export before any credits are reserved, but only if
`NEXT_PUBLIC_STORAGE_PROVIDER` was `google_drive`; at the time it defaulted to `'supabase'`, a storage
provider that no longer existed.

### Problem

The test file itself was the product of an earlier cleanup. In August 2026, eleven of its twelve cases
turned out to be unable to fail for any change to the route (one asserted `expect(402).toBe(402)` on an
object it had built itself). They were replaced by eight cases against the real handler, each one seen
red before it was green.

One of the new cases, "blocks with 403 before the quota gate when the Drive token is unusable", had been
seen red and green on the author's machine, where `.env.local` set the variable. In a fresh clone without
that file, the Drive check never runs and the test fails. Found in December 2026 while preparing this
repository for publication, by running the suite in more than one environment state. Red-before-green
had been done honestly; it had just been done in one environment.

### Fix

The test pins the variable itself with `vi.stubEnv('NEXT_PUBLIC_STORAGE_PROVIDER', 'google_drive')` and
restores it after each case. Checked red without the pin and green in three environment states with it.

## Guard that keeps it fixed

- The rewritten security specs assert destinations and status codes, which fail visibly when the
  session is missing.
- The export test no longer depends on any local file.
- **Not fixed, and recorded instead:** `tests/setup.ts` still loads `.env.local` for every unit test, so
  other tests could depend on it in the same way; they have not been audited.
- **Fixed at the root afterwards:** the 16 call sites that defaulted the storage provider to `'supabase'`
  now all go through `readStorageConfig()`, which defaults to `google_drive` and rejects unknown values; a
  guard test fails if a scattered read or a `'supabase'` fallback comes back. In a fresh clone the export
  orchestrator therefore asks the user to reconnect Google Drive *before* reserving any credits.

## The same pattern in the test runner

The wrapper script behind every `npm run test:*` command (`scripts/test-summary.js`) had its own
versions of the problem, fixed one at a time in 2026:

- A suite that failed to load (an unresolved import, a syntax error) registered zero tests, so the
  summary printed "All tests passed!" and exited 0. It now fails the run and lists such suites by name
  with their load error (July). The next day, eleven suites that had silently failed to load, all
  because a mock lacked one export, came back with 121 tests.
- The local-database suites only run when a database is reachable, so nobody saw that 15 of their
  tests had been failing since May, or that suites sharing an existing account raced each other in
  parallel runs. Each suite now creates and removes its own throwaway user (October).
- A run in which every test was skipped, and later a run in which no test file matched, were reported
  as passes; both now say what actually happened (October).

## Lesson

The red phase is part of the test: watch it fail, and read *why* it fails, before trusting it to pass.
A test that asserts that something is absent cannot fail once the user ends up somewhere else, so it is
worse than no test: it looks like coverage. And any test that reads ambient configuration, such as an
environment file, a host name or a cookie domain, has to pin that configuration itself, or it is testing
the machine it happens to run on.
