# Security E2E Tests — Playwright UI Tests

**Total: 46 tests in 6 files, all green (measured 2026-08-28)** | **Tool: Playwright**
| **Config: `playwright.local.config.ts`**

Run: `npm run test:e2e:local` · counts per file: `npx playwright test
--config=playwright.local.config.ts --list`

> API-only tests migrated to Vitest: `tests/security/` (151 tests) — run with
> `npm run test:security:api`

> **Do not maintain a per-test table here.** The one this file used to carry drifted
> into fiction: it listed a `showcase-access.spec.ts` that no longer exists, cases
> against `/story-spark` (route deleted May 2026), and a "Known Issues: None" line
> while the suite could not start at all. Counts come from `--list`; what each file
> guards is below, and the reasoning lives in the spec headers, next to the code it
> explains.

| File | Tests | Guards |
|------|-------|--------|
| `beta-guard.spec.ts` | 15 | BetaGuard vs. the admin gate — two different gates, and the admin gate runs first |
| `admin-authorization.spec.ts` | 12 | `/admin/*` reachable for admins, refused for everyone else |
| `smoke-auth.spec.ts` | 11 | The three seed users authenticate; anonymous stays out; the seed data the suite assumes actually exists |
| `anonymous-access.spec.ts` | 5 | Public pages open, protected pages bounce |
| `rls-isolation.spec.ts` | 2 | One user's books never appear in another user's library dialog |
| `account-deletion.spec.ts` | 1 | GDPR Art. 17 deletion through the UI, verified in the DB |

---

## Known Issues

None open. The five that were open on 2026-08-28 are in "Fixes Applied" below —
worth reading, because four of them were green-looking or silent rather than loud.

---

## Fixes Applied

| Area | Issue | Fix |
|------|-------|-----|
| `proxy.ts` | BetaGuard was client-side only — pending users could call APIs directly | Server-side `account_status` check with 60s cache in the proxy |
| `admin/beta-users`, `admin/users/search` | Queried `deleted_at`, dropped in migration 020 → 500 | Removed all 5 `.is('deleted_at', null)` calls |
| `playwright.local.config.ts` (28.08.) | `baseURL`/`webServer.url` pointed at `127.0.0.1`; `next dev --hostname localhost` binds `::1` only, so the readiness probe never succeeded and **no test ran at all** — the suite reported a webServer timeout, not failures | Both switched to `localhost` |
| `local-auth.fixture.ts` (28.08.) | Seed users had never accepted `CURRENT_TOS_VERSION`, so the consent modal covered every page under test | Fixture inserts the acceptance, deriving the version from the constant so a terms change cannot strand it |
| `temp-user.helper.ts` (28.08.) | Auth cookie scoped to `127.0.0.1` alone — the same bug `local-auth.fixture.ts` had already fixed and documented; the temp user browsed anonymously | Cookie planted on both app hosts, plus a ToS acceptance |
| `smoke-auth.spec.ts` (28.08.) | Asserted English phrases ("login required", "welcome to scribomate") against a German-only UI | Asserts the destination instead, like `anonymous-access.spec.ts` |
| `beta-guard.spec.ts` (28.08.) | Navigated to `/book-creator` and `/whiteboard/conversation` without a `bookId`. `useBookFromUrl({ required: true })` bounces to `/`, and the proxy forwards an authenticated user to `/dashboard` — the same place the admin gate sends people, so the assertion could not tell the two apart. One of these had been passing only because the ToS modal stopped the app from initialising | Both navigate with a seed `bookId` |
| `rls-isolation.spec.ts` (28.08.) | Clicked a "View all" button renamed to `atelier.footer.library` | Selector matches "Library"/"Bibliothek" |

---

## Infrastructure

| Component | File |
|-----------|------|
| Auth fixture (adminPage, approvedPage, pendingPage) | `fixtures/local-auth.fixture.ts` |
| DB helper (execLocalSQL, queryLocalDB, countLocalDB) | `helpers/db-helper.ts` |
| Temp user helper (createTempUser, createTestBook) | `security/helpers/temp-user.helper.ts` |
| Playwright config | `playwright.local.config.ts` |
| Seed data | `supabase/seed.sql` (search "E2E TEST USERS") |
| npm script | `npm run test:e2e:local` |
