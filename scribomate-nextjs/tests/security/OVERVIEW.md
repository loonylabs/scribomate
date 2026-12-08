# Security API Tests — Vitest

**Total: 173 tests in 12 files, all green (measured 2026-10-15, after lockdown round 2)** | **Tool: Vitest** | **Config: `vitest.security.config.ts`**

Run: `npm run test:security:api`

> Requires: local Supabase running (`npx supabase start`) + dev server (`npm run dev`).
> Exception: `db-client-privileges.test.ts` needs Supabase only —
> `npm run test:security:api -- tests/security/db-client-privileges.test.ts`

---

## Summary

| File | Tests | What it tests |
|------|-------|---------------|
| `api-protection.test.ts` | 7 | 401 for unauthenticated, pending user 403 enforcement |
| `auth-sweep.test.ts` | 47 | Comprehensive 401 sweep across all protected endpoints |
| `rls-isolation.test.ts` | 5 | RLS book isolation via API + DB verification |
| `rls-cross-user.test.ts` | 15 | Cross-user RLS for series, worlds, collections, sections |
| `admin-authorization.test.ts` | 15 | Role gating (401/403/200), ownership checks, CMS admin |
| `admin-write-endpoints.test.ts` | 8 | POST/PATCH/DELETE admin endpoints blocked for non-admins |
| `admin-routes-full.test.ts` | 30 | Extended admin + referral admin routes (audio-assets, partners, commissions, payouts) |
| `book-deletion.test.ts` | 2 | CASCADE deletion (incl. sess_whiteboard), delete-preview |
| `account-deletion.test.ts` | 3 | GDPR Art. 17 full deletion (incl. sess_whiteboard), anonymization, re-registration |
| `whiteboard-deletion.test.ts` | 3 | Session deletion, conversation clearing, cross-user RLS |
| `public-endpoints.test.ts` | 6 | Public CMS routes + proxy auth enforcement |
| `db-client-privileges.test.ts` | 32 | What a browser session can do **directly against PostgREST**, past every API route: grants and every writable table vs. the allowlists in `tests/shared/clientPrivileges.ts`, the attacks of 2026-10-15 (mint credits, self-promote to admin, rewrite own balance, forge consent, delete usage logs, grant Mira cards, inject shared audio assets, attach jobs to foreign books), and the user-session writes the app still needs |

---

## All Tests by File

### `api-protection.test.ts` — 7 tests

| # | Test | Verifies |
|---|------|----------|
| 1 | GET /api/books → 401 (unauthenticated) | Auth required |
| 2 | POST /api/ai/genre/create → 401 | Auth required |
| 3 | POST /api/whiteboard/session → 401 | Auth required |
| 4 | GET /api/purchases/history → 401 | Auth required |
| 5 | pending user GET /api/books → 403 | Proxy blocks pending users |
| 6 | pending user POST /api/ai/genre/create → 403 | Proxy blocks pending users |
| 7 | pending user GET /api/users/role → not 403 | Allowed routes accessible |

### `auth-sweep.test.ts` — 47 tests

Comprehensive 401 sweep — one test per protected endpoint, grouped by domain. All anonymous (no cookie).

| Domain | Endpoints tested |
|--------|-----------------|
| Books | GET /api/books, POST, GET/{id}, DELETE/{id}, PUT reorder, GET/{id}/sections |
| AI — Book Creator | POST character/create, plot/create, narrative/create |
| AI — Section Wizard | POST beats, drafts |
| AI — Illustration | POST extract-protagonist, generate-moment-prompt |
| AI — Manual Auth | POST cover/concept, translation/translate-section |
| Whiteboard | POST session, GET session, POST extract, POST generate-story-concept |
| Story Spark | POST generate-concept, POST save-book, GET tags |
| Exports | POST initiate, epub/initiate, section-image/initiate, story-video/initiate |
| Series | GET, POST, GET/{id} |
| Worlds | GET, POST, GET/{id} |
| Collections | GET, POST, GET/{id} |
| Users | GET quota, usage, role |
| Agent | POST create-book, book-pipeline |
| Purchases | POST initiate, checkout-ls |
| Preferences | GET model-selections, POST bulk |
| Voice Assignments | GET book/{id}, GET {sectionId} |

### `rls-isolation.test.ts` — 5 tests

| # | Test | Verifies |
|---|------|----------|
| 7 | GET /api/books returns only admin own books | RLS filters API response |
| 8 | GET /api/books returns only approved user own books | RLS filters API response |
| 9 | GET /api/books/[otherUserBookId] → 404 (approved → admin book) | RLS hides by ID |
| 10 | GET /api/books/[otherUserBookId] → 404 (admin → approved book) | RLS hides by ID |
| 11 | direct DB shows all E2E books (bypasses RLS) | Confirms RLS, not app logic |

### `rls-cross-user.test.ts` — 15 tests

Cross-user RLS isolation for series, worlds, collections, sections.
Creates entities as admin in `beforeAll`, cleans up in `afterAll`.

DELETE handlers now return 404 when RLS filters the entity (pre-check verifies existence).

| Direction | Tests |
|-----------|-------|
| Approved → Admin READ | GET series, worlds, collections, books, sections → 404 (5 tests) |
| Approved → Admin WRITE | DELETE books/series/worlds/collections → 404, PATCH section → 404, PUT series → 404 (6 tests) |
| Admin → Approved | GET book → 404, DELETE book → 404, GET section → 404, PATCH section → 404 (4 tests) |

### `admin-authorization.test.ts` — 15 tests (updated cms03: added CMS admin)

| # | Test | Verifies |
|---|------|----------|
| 19-21 | anonymous → admin endpoints → 401 | Auth required (3 endpoints) |
| 22-24 | approved → admin endpoints → 403 | Admin role required (3 endpoints) |
| 25-27 | pending → admin endpoints → 401/403 | Admin role required (3 endpoints) |
| 28-30 | admin → admin endpoints → 200 | Admin access works (3 endpoints) |
| 31 | anonymous cannot access CMS admin channels | GET /api/admin/cms/channels → 401 |
| 32 | approved user cannot access CMS admin channels | GET /api/admin/cms/channels → 403 |
| 33 | admin can access CMS admin channels | GET /api/admin/cms/channels → 200 |

### `admin-write-endpoints.test.ts` — 8 tests

| # | Test | Verifies |
|---|------|----------|
| 36 | POST /api/admin/coupons → anonymous 401 | Auth required |
| 37 | POST /api/admin/coupons → approved 403 | Admin role required |
| 38 | PATCH /api/admin/beta-users/[id] → anonymous 401 | Auth required |
| 39 | PATCH /api/admin/beta-users/[id] → approved 403 | Admin role required |
| 40 | PATCH /api/admin/coupons/[id] → anonymous 401 | Auth required |
| 41 | PATCH /api/admin/coupons/[id] → approved 403 | Admin role required |
| 42 | DELETE /api/admin/coupons/[id] → anonymous 401 | Auth required |
| 43 | DELETE /api/admin/coupons/[id] → approved 403 | Admin role required |

### `admin-routes-full.test.ts` — 30 tests

Extended admin + referral admin route coverage.

| Role | Endpoints | Tests |
|------|-----------|-------|
| Anonymous → 401 | audio-assets (GET/POST/PATCH/DELETE), users/search, partners (GET/POST), commissions, payouts (GET/POST) | 10 |
| Approved → 403 | Same endpoints | 10 |
| Admin → auth passes (GET) | audio-assets, users/search, partners, commissions, payouts | 5 |
| Admin → auth passes (WRITE) | POST audio-assets, PATCH/DELETE audio-assets/{id}, POST partners, POST payouts | 5 |

### `book-deletion.test.ts` — 2 tests

| # | Test | Verifies |
|---|------|----------|
| 44 | deleting a book cascades to sections | DELETE /api/books/{id} → sections gone |
| 45 | delete-preview returns correct counts | GET /api/books/{id}/delete-preview is accurate |

### `account-deletion.test.ts` — 3 tests

| # | Test | Verifies |
|---|------|----------|
| 46 | full account deletion via API removes all data | Profile, books, sections, quota, auth.users deleted |
| 47 | legal records are anonymized, not deleted | `aud_tos_acceptances.user_id = NULL`, email preserved |
| 48 | re-registration works after deletion | Same email, new user ID, no data leakage |

### `whiteboard-deletion.test.ts` — 3 tests

| # | Test | Verifies |
|---|------|----------|
| 49 | admin can delete own whiteboard session via API | DELETE /api/whiteboard/session/{id} → row gone |
| 50 | conversation clear preserves session row but resets phase | DELETE .../conversation → row kept, phase0 |
| 51 | approved user cannot delete admin whiteboard session (RLS) | Cross-user deletion blocked by RLS |

### `public-endpoints.test.ts` — 6 tests (updated cms05: CMS routes replace showcase)

Tests split into two groups: routes in `proxy.ts PUBLIC_ROUTES` (should be accessible)
and routes NOT in `PUBLIC_ROUTES` (proxy blocks with 401).

| # | Test | Verifies |
|---|------|----------|
| 49 | GET /api/cms/channels → 200 | Public CMS route accessible |
| 50 | GET /api/cms/channels/{name}/books → 200 or 404 (not 401) | Public CMS sub-route accessible |
| 51 | GET /api/tiers → 401 | Proxy blocks (not in PUBLIC_ROUTES) |
| 52 | GET /api/overlays/list → 401 | Proxy blocks (not in PUBLIC_ROUTES) |
| 53 | GET /api/compliance/tos/version → 401 | Proxy blocks (not in PUBLIC_ROUTES) |
| 54 | GET /api/ai-assistant/health → 401 | Proxy blocks (not in PUBLIC_ROUTES) |

---

## Infrastructure

| Component | File |
|-----------|------|
| Auth helper (signIn, getAuthCookie, TEST_USERS) | `helpers/auth.ts` |
| API helper (api.get/post/put/patch/delete) | `helpers/api.ts` |
| DB helper (execLocalSQL, queryLocalDB, countLocalDB) | `helpers/db.ts` → re-exports from `e2e/helpers/db-helper.ts` |
| Temp user helper (createTempUser, createTestBook) | `helpers/temp-user.ts` |
| Vitest config | `vitest.security.config.ts` |
| Seed data | `supabase/seed.sql` (search "E2E TEST USERS") |
| npm script | `npm run test:security:api` |

---

## Known Issues

None currently.

---

## Fixes Applied

| Route | Issue | Fix |
|-------|-------|-----|
| `POST /api/admin/coupons` | `withValidation` ran body validation before `requireAdmin()` → non-admins got 400 instead of 403 | Replaced with manual `requireAdmin()` → `validateBody()` order |
| `proxy.ts` | BetaGuard was client-side only — pending users could call APIs directly | Added server-side `account_status` check with 60s cache in proxy |
| `admin/beta-users`, `admin/users/search` | Queried `deleted_at` column which was dropped in migration 020 → 500 error | Removed all 5 `.is('deleted_at', null)` filter calls |
| `DELETE /api/books,series,worlds,collections` | Returned 200 for non-existent/non-owned resources | Added pre-check SELECT before delete; returns 404 if entity not found |
| Database grants (2026-10-15) | ~50 SECURITY DEFINER functions executable by `anon` (incl. `add_credits_to_user`); `user_profiles` update policy let a user set its own `role`; own balance row deletable/insertable; consent rows forgeable | Migration `20261015120000_lock_down_client_privileges.sql`, guarded by `db-client-privileges.test.ts` + `tests/unit/supabase/securityDefinerLockdown.test.ts` |
| `POST /api/account/refund-request` (2026-10-15) | A withdrawal could name another user's order id | `calculateWithdrawalRefund(purchaseId, userId)` answers a foreign order like an unknown one |
| `POST /api/subscriptions/upgrade` (2026-10-15) | Would grant tier + credits without payment; dead only because it queried a non-existent column | Route deleted |

The three 2026-10-15 rows come from a self-audit. The hosted service never had external users: every
production account belonged to the operator.

---

## Migration History

Migrated from Playwright (`tests/e2e/security/`) in March 2026.
UI tests remain in Playwright — see `tests/e2e/security/OVERVIEW.md`.
