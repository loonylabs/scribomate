# Testing Guide

Comprehensive testing strategy for Scribomate Next.js using **Vitest** (Unit/API/Integration) and **Playwright** (E2E).

## Test Pyramid

```
                    ┌─────────────────┐
                    │  E2E (Playwright)│  ← 21 Tests (Full flows)
                    │   Full System    │
                    └────────┬────────┘
                             │
    ┌────────────────────────┼────────────────────────┐
    │                        │                        │
┌───┴────┐   ┌───────────────┴───────────────┐   ┌───┴────┐
│ API    │   │      Integration Tests        │   │ Unit   │
│ Tests  │   │   (Live LLM + Context Flow)   │   │ Tests  │
│ 40+    │   │          89 tests             │   │ 20+    │
└────────┘   └───────────────────────────────┘   └────────┘
```

**Total Vitest Tests: 300+** (as of 2025-12-27)
**Total Test Files: 61**

---

## Quick Start

```bash
# Run all unit + API + integration tests
npm test

# Run only unit tests
npm run test:unit

# Run only API tests
npm run test:api

# Run integration tests (LIVE LLM - requires API keys + credits)
INTEGRATION_TEST_LLM=true npx vitest run tests/integration

# Run with coverage
npm run test:coverage

# Run E2E tests
npm run test:e2e

# Run ALL tests (Vitest + Playwright)
npm run test:all

# Watch mode (development)
npm test -- --watch
```

---

## Test Structure

```
scribomate-nextjs/
├── tests/
│   ├── setup.ts                    # Global test setup (mocks, env vars)
│   ├── mocks/
│   │   └── supabase.ts             # Supabase mock helpers
│   │
│   ├── unit/                       # Unit Tests (Vitest)
│   │   ├── actions/                # Server actions tests
│   │   ├── components/             # React component tests
│   │   ├── lib/                    # Library function tests
│   │   ├── pages/                  # Page component tests
│   │   ├── quota/                  # Quota system tests
│   │   ├── shared/                 # Shared utilities tests
│   │   └── usecases/               # UseCase base class tests
│   │
│   ├── hooks/                      # React Hooks Tests (Vitest)
│   │   └── useBookCreator.test.tsx
│   │
│   ├── api/                        # API Route Tests (Vitest)
│   │   ├── health.test.ts
│   │   ├── ai/                     # AI generation endpoints
│   │   │   ├── section-wizard/     # Section Wizard (beats, drafts, etc.)
│   │   │   ├── text-improvement/   # Text tools (synonym)
│   │   │   ├── compression/        # Entity compression
│   │   │   └── *.test.ts           # Entity creation tests
│   │   ├── ai-assistant/           # AI Assistant pipeline
│   │   ├── books/                  # Book CRUD endpoints
│   │   ├── models/                 # Available models endpoint
│   │   ├── preferences/            # User preferences
│   │   ├── purchases/              # Stripe checkout
│   │   ├── stripe/                 # Webhook handling
│   │   ├── subscriptions/          # Subscription management
│   │   ├── usage/                  # Credit usage tracking
│   │   ├── users/                  # User quota endpoints
│   │   ├── whiteboard/             # Whiteboard AI endpoints
│   │   └── worlds/                 # World entities endpoints
│   │
│   ├── integration/                # Integration Tests (LIVE LLM)
│   │   ├── helpers/
│   │   │   ├── live-llm-test-helper.ts   # LLM test utilities
│   │   │   └── flow-test-context.ts      # Context chaining helper
│   │   └── usecases/
│   │       ├── book-creator.integration.test.ts       # 18 isolated tests
│   │       ├── book-creator-flow.integration.test.ts  # 8 chained flow tests
│   │       ├── section-creator.integration.test.ts    # 56 isolated tests
│   │       ├── section-creator-flow.integration.test.ts # 7 chained flow tests
│   │       ├── whiteboard.integration.test.ts         # Whiteboard tests
│   │       └── utility.integration.test.ts            # Utility tests
│   │
│   └── e2e/                        # E2E Tests (Playwright)
│       ├── fixtures/               # Auth fixtures
│       ├── helpers/                # Test helpers
│       └── *.spec.ts               # 21 E2E tests
│
├── vitest.config.ts                # Vitest configuration
└── playwright.config.ts            # Playwright configuration
```

---

## Unit Tests (Vitest)

### Purpose
Test individual functions, classes, and utilities in isolation.

### Current Tests

| Category | Files | Description |
|----------|-------|-------------|
| `unit/quota/` | 1 | Quota system (withQuotaTracking, checkUserQuota) |
| `unit/actions/` | 2 | Server actions (books, preferences) |
| `unit/components/` | 1 | React components (SelectionCard) |
| `unit/lib/` | 1 | Library utilities (rate-limit) |
| `unit/pages/` | 1 | Page components (FAQ) |
| `unit/shared/` | 1 | Shared utilities (data-extractor) |
| `unit/usecases/` | 4 | UseCase base classes and templates |

### Key Test Categories

#### Quota Tests (`unit/quota/`)

**withQuotaTracking wrapper:**
- ✅ Executes operation and returns result with quotaInfo
- ✅ Throws QuotaExceededError when user has no credits
- ✅ Throws QuotaExceededError when user_quotas query fails
- ✅ Throws error when UseCase returns incomplete data (billing enforcement)
- ✅ Infers provider from model name

**checkUserQuota function:**
- ✅ Returns hasCredits=true when user has credits
- ✅ Returns hasCredits=false when user has no credits
- ✅ Returns default values when query fails

#### UseCase Base Tests (`unit/usecases/`)

**BookCreatorBaseUseCase:**
- ✅ Context enrichment with book data
- ✅ Prompt building with templates
- ✅ Error handling for invalid inputs

**SectionCreatorBaseUseCase:**
- ✅ Beat/draft context injection
- ✅ Previous section handling
- ✅ Template application

### Writing Unit Tests

```typescript
// tests/unit/example.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { myFunction } from '@/lib/myModule';

// Mock dependencies
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

describe('myFunction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does something', async () => {
    // Arrange
    const input = 'test';

    // Act
    const result = await myFunction(input);

    // Assert
    expect(result).toBe('expected');
  });
});
```

---

## API Tests (Vitest)

### Purpose
Test Next.js Route Handlers in isolation with mocked dependencies.

### Current Tests

| Category | Files | Endpoints |
|----------|-------|-----------|
| **Core** | | |
| `api/health.test.ts` | 1 | `GET /api/health` |
| `api/models/*.test.ts` | 1 | `GET /api/models` |
| **Whiteboard** | | |
| `api/whiteboard/*.test.ts` | 7 | Adaptive message, extract, prompts, DNA, seed, wild-ideas, delete |
| **AI Entity Creation** | | |
| `api/ai/*.test.ts` | 8 | Genre, Setting, Audience, Plot, Narrative, Character, BookTitle, Section |
| **Section Wizard** | | |
| `api/ai/section-wizard/*.test.ts` | 6 | Beats, Drafts, Critique, Rewrite, Rewrite-Focused, Summary |
| **AI Tools** | | |
| `api/ai/text-improvement/*.test.ts` | 1 | Synonym generation |
| `api/ai/compression/*.test.ts` | 1 | Entity compression |
| **AI Assistant** | | |
| `api/ai-assistant/*.test.ts` | 1 | Super-pipeline (process, mode-switch) |
| **Books** | | |
| `api/books/*.test.ts` | 5 | Books CRUD, activate, sections, section-by-id |
| **Worlds** | | |
| `api/worlds/*.test.ts` | 4 | Worlds, entities, entity-by-id, world-by-id |
| **User & Billing** | | |
| `api/users/*.test.ts` | 1 | User quota |
| `api/usage/*.test.ts` | 1 | Credits by book |
| `api/preferences/*.test.ts` | 1 | Model selections |
| `api/purchases/*.test.ts` | 1 | Stripe checkout |
| `api/stripe/*.test.ts` | 1 | Webhook handling |
| `api/subscriptions/*.test.ts` | 2 | History, upgrade |

### Test Categories

#### `health.test.ts`

- ✅ Returns healthy status when database is accessible
- ✅ Returns unhealthy status when database fails
- ✅ Returns healthy when no rows exist (empty table)
- ✅ Includes environment and version info
- ✅ Sets no-cache headers

#### `whiteboard/*.test.ts`

Whiteboard endpoints for Phase 0-2 (extraction, prompts, DNA, seeds):
- ✅ Returns 401 when not authenticated
- ✅ Returns 400/404 for missing data
- ✅ Returns success with AI generated content
- ✅ Validates input parameters (titles, tags, etc.)
- ✅ Handles phase transitions correctly

#### BookCreator Endpoints (`tests/api/ai/*.test.ts`)

All 8 BookCreator endpoints share the same test pattern:
- ✅ Returns 401 when not authenticated
- ✅ Returns 400 when userInstruction is missing
- ✅ Returns 400 when model is missing
- ✅ Returns success with generated content
- ✅ Passes scribomateBookData to usecase

#### Section Wizard Endpoints (`tests/api/ai/section-wizard/*.test.ts`)

Endpoints for writing book sections (beats -> drafts -> critique -> rewrite -> summary):
- ✅ Returns 401 when not authenticated
- ✅ Returns 400 when required inputs (draft, beat, model) are missing
- ✅ Returns success with AI generated content
- ✅ Passes full book context (sections, summaries) to usecases
- ✅ Handles focused vs full rewrites correctly

#### Specialized Tools (`tests/api/ai/*`)

- **Text Improvement**: `POST /api/ai/text-improvement/synonym` (Synonyme)
- **Compression**: `POST /api/ai/compression/entity` (Entity Verdichtung)

#### AI Assistant (`tests/api/ai-assistant/*`)

- **Super Pipeline**: `POST /api/ai-assistant/super-pipeline/process` (Orchestrated multi-layer chat)
- **Mode Switch**: `POST /api/ai-assistant/super-pipeline/mode-switch` (AI_ASKS ↔ USER_ASKS)

### Writing API Tests

```typescript
// tests/api/my-endpoint.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '@/app/api/my-endpoint/route';
import { createMockSupabaseClient } from '../mocks/supabase';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

import { createClient } from '@/lib/supabase/server';

describe('POST /api/my-endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns success response', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: { my_table: { data: { id: '123' }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new Request('http://localhost/api/my-endpoint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'value' }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
  });
});
```

---

## Local DB suites (Vitest + local Supabase, no LLM)

`tests/integration/db/` plus one file under `security/` check credits, refunds, commissions, RLS and the GDPR export against the **real local database**, without a single LLM call — so they cost nothing. As of 2026-10-15: 10 files, 66 tests, green three times in a row in parallel, database unchanged afterwards.

```bash
RUN_LOCAL_DB_TESTS=1 npm test -- tests/integration/db tests/integration/security/connection-kill-pre-deduction.test.ts
```

The most important ones for the credit path:

| File | Checks |
|-------|-------|
| `db/credit-reservation.test.ts` | `reserve_credits` / `commit_credits` / `refund_credits` / atomic job creation, overbooking protection, concurrency |
| `db/llm-orchestrator.test.ts` | `LLMJobOrchestrator` in full: reservation → worker → commit or refund, 402, idempotency |
| `db/top-up-pipeline-reservation.test.ts` | Top-up reservation for pipelines |
| `db/complete-refund-request.test.ts` | Refund: exactly one of webhook and function books it |
| `security/connection-kill-pre-deduction.test.ts` | A connection drop in the middle of a job leaves the balance consistent |

- **Six files only run with `RUN_LOCAL_DB_TESTS=1`.** Without the variable they are skipped; if *nothing* ran, the summary says "No test ran — all N skipped" and lists the files. Until 2026-10-15 it said "All tests passed!" there — and two suites were red unnoticed for five months (outdated mock after the tier refactor of 09 May), a third since May because the local billing periods had expired.
- **Four files run without the variable** as soon as the local DB is reachable (`commission-reversal`, `complete-refund-request`, `gdpr-export-completeness`, `cfg-models-eu-safety`) — so also in `npm test` / `test:changed` when Docker is running.
- **Each file creates its own throwaway users** (`createEphemeralTestUser` in `tests/helpers/testUserFactory.ts`) and removes them again together with bookings, jobs and purchases. Before, the suites borrowed existing users — usually the developer account —, ran in parallel against each other, left a wrong balance there, and one even deleted *all* `refund_settlement` bookings of the DB.
- When to run: on changes to `src/lib/services/jobs/**`, `src/lib/services/billing/**`, the credit RPCs or their privileges. Before a live LLM test, not instead of one — they prove the bookkeeping, not the model.

---

## Integration Tests (Vitest + Live LLM)

### Purpose
Test complete UseCase execution with **real LLM calls** to verify:
- AI generates valid, parseable responses
- Context is correctly injected into prompts
- UseCases handle real-world AI output variations

### Requirements
- **API Keys**: Valid LLM provider keys in `.env.local`
- **Credits**: Tests consume real credits (use budget models)
- **Environment**: Set `INTEGRATION_TEST_LLM=true` to run

### Running Integration Tests

```bash
# Run all integration tests (LIVE LLM)
INTEGRATION_TEST_LLM=true npx vitest run tests/integration

# Run specific test file
INTEGRATION_TEST_LLM=true npx vitest run tests/integration/usecases/book-creator.integration.test.ts

# Run flow tests only (chained context)
INTEGRATION_TEST_LLM=true npx vitest run tests/integration/usecases/book-creator-flow.integration.test.ts

# Live-LLM tests for /initiate routes (R42 — orchestrator + DB + LLM end-to-end)
# NOTE: There is deliberately NO collective script any more (test:integration:llm is removed) —
# one npm script per test file, see "Live-LLM Suite — single npm scripts" below.
INTEGRATION_TEST_LLM=true \
  GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
  GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
  npx vitest run --config vitest.integration-llm.config.ts \
  tests/integration/llm-routes/routes/<file>.live.test.ts
```

### R42 Integration Suite — `/initiate` Routes End-to-End

`tests/integration/llm-routes/` covers every `/initiate` LLM route through
the full LLMJobOrchestrator pipeline (atomic credit reservation → real LLM
call → commit_credits → ledger entry). See
[`tests/integration/llm-routes/README.md`](../tests/integration/llm-routes/README.md)
for the test matrix, file layout, and cost summary.

Key invariants asserted per route:
- 200 + jobId on /initiate
- worker reaches `completed`, `result_data` validates against schema
- `credits_actual ≤ credits_reserved`
- balance dropped by ~`credits_actual`, `reserved_credits=0` after
- `bill_usage_logs` + `bill_credit_ledger` rows match the deduction

Cross-cutting flow tests verify pre-deduction visibility, idempotency
(60s window), insufficient-credits → 402, and preValidate gates
(409 CASTING_REQUIRED, 422 NO_CHARACTERS).

### Live-LLM Suite — single npm scripts (USER-INVOKED ONLY)

> **Start manually only, never automatically (CI, agents).** They cost real money and need
> `GOOGLE_CLOUD_PROJECT` + `GOOGLE_APPLICATION_CREDENTIALS` as ENV. A live run is indicated
> when a change touches job orchestration, `/initiate` routes, pipeline phases, reservation RPCs
> or the schemas of the LLM job routes.

The full suite deliberately no longer exists as a single script (`test:integration:llm` removed) — it
grew into the adventure-build workload, did not run through reliably in >10 min and often hung
in `waitForPipelineCompletion`. Split into individual scripts per test file:

```bash
# Adventure build pipeline (individual build passes)
npm run test:adventure:build-dares              # Pass 3b₂ DAREs (Pass-B nach 2026-05-17 split) — minigame+cap
npm run test:adventure:build-minigame-cap       # Mini-game cap safety-net (regression)
npm run test:adventure:build-minigames          # Mini-game DAREs + combatMinigame + playerSelf.dares
npm run test:adventure:build-intro              # Narrative intro (Pass 7)
npm run test:adventure:build-self-markers       # playerSelf marker rules + OOD
npm run test:adventure:build-spatial            # NPC-spatial-scope (markers in same location only)
npm run test:adventure:build-spatial-zahnradhof # Synthetic-input spatial drift (Zahnradhof fixture)

# Adventure-Build End-to-End (volle Pipeline)
npm run test:adventure:e2e                      # 3 cases: LITE + FULL + PLAYER-SELF (~8 min)
                                                # ⚠️ derzeit oft Schema-Noise-Fail, siehe Backlog

# Adventure-Play (Engine + Walkthrough)
npm run test:adventure:walkthrough              # Solver-based walkthrough
npm run test:adventure:inline-markers           # Inline marker parsing/sanitiser

# Adventure-Prep (Vor-Build)
npm run test:adventure:prep                     # Extract-hooks + extract-section-context
npm run test:adventure:prep-malu                 # talking-kettle NPC regression case (invented fixture)
```

**Direct Vitest call** (for routes other than Adventure):
```bash
INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
  GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
  npx vitest run --config vitest.integration-llm.config.ts \
  tests/integration/llm-routes/routes/<file>.live.test.ts
```

> **Inline env on Windows:** The npm scripts above are defined with Unix inline env
> (`INTEGRATION_TEST_LLM=true …`). Works in Bash/Git Bash on every platform. On Windows
> CMD/PowerShell directly they fail with `Der Befehl "INTEGRATION_TEST_LLM" ist falsch geschrieben` (German Windows message: "the command is misspelled") —
> use Git Bash or WSL, or switch the scripts to `cross-env`.

Provider JSON parse failures (`Unexpected token 'H'`) make the test transiently flaky — running it
once more is usually enough. Schema validation failures in build-interactables (e.g.
`recoveryOnFail` as an array instead of an object, `prompt` missing on `sequence-puzzle`) are a known
LLM compliance problem ("schema noise"). Coverage-Matrix: `tests/integration/llm-routes/README.md`
(51 routes covered, 9 explicitly skipped).

### Live-LLM Eval-Test Conventions (CRITICAL)

**Test data must not collide with prompt examples.** Live-LLM eval suites that assert prompt-rule
conformance (marker rules, schema rules, classification rules) MUST use entity IDs, item names, NPC
names, and player names that are NOT present as worked examples in the prompt being tested.
Otherwise a 100% pass-rate proves only that the LLM memorised the prompt's worked example — not that
it understood the general rule.

The trap was discovered on 2026-05-15 in `adventure-build-self-markers.live.test.ts` (item-ID
`item_mamas_brief` matched the prompt's worked example verbatim) and in
`adventure-inline-markers.live.test.ts` (5 of 12 scenarios used `fidibus` / `item_amulett` /
`item_schluessel` / `tagebuch` / player-name `Marit` — all prompt-cited).

**Required pattern for new eval scenarios:**
1. Grep the target UseCase's prompt-builder for any `[[<id>|...]]` markers, named example fixtures,
   or quoted entity names (`"Schorsch" der Hund`, `[[__player_self__|Marit]]`, etc.).
2. Choose test IDs / names with no substring overlap (`npc_glimmschnauz`, `item_sternenscherbe`,
   `Mira`, `Bello`).
3. Where a name overlap is intentional (regression guard for a specific bug — see
   `adventure-prep-malu.live.test.ts` "Der Pfeifer"), add an `INTENTIONAL PROMPT-OVERLAP NOTE:`
   block to the test file header explaining: which prompt cites the name, why the overlap is
   deliberate, and how the assertions remain meaningful (output-shape-based rather than literal-string).

When a Live-LLM eval suite passes ≥95% in-distribution but you suspect overfitting, add an
OOD-scenario pair (different protagonist, setting, genre, IDs) and require the same 95% threshold
there. See `adventure-build-self-markers.live.test.ts` scenarios `05-07-ood-*` for the template.

### Test Types

#### Isolated Tests (74 tests)
Each UseCase tested independently with mock context:
- `book-creator.integration.test.ts` - 18 tests (Genre, Character, Setting, etc.)
- `section-creator.integration.test.ts` - 56 tests (Beats, Drafts, Critique, Rewrite, Summary)
- `whiteboard.integration.test.ts` - Whiteboard conversation tests

#### Flow Tests (15 tests) ⭐ NEW
Chained tests that simulate real user behavior:

**Book Creator Flow** (`book-creator-flow.integration.test.ts`):
```
Genre → Character → Setting → Audience → Plot → Narrative
  ↓         ↓          ↓          ↓         ↓        ↓
 Each step's output becomes context for the next step
```

**Section Creator Flow** (`section-creator-flow.integration.test.ts`):
```
Beats → Drafts → Critique → Rewrite → Summary
  ↓        ↓         ↓          ↓         ↓
 Beat context injected into all subsequent steps
```

### Context Injection Verification

Flow tests verify that context is **actually injected** into prompts:

```typescript
// Example: Verify genre name appears in character prompt
const result = await createCharacterUseCase.execute(request);

// CRITICAL: Check usedPrompt contains previous context
expect(result.usedPrompt).toContain(generatedGenreName);
expect(result.usedPrompt).toContain(generatedCharacterName);
```

### FlowTestContext Helper

```typescript
import { createFlowContext } from '../helpers/flow-test-context';

const flow = createFlowContext('de', 'Kinderbuch');

// Step 1: Generate and select genre
const genreResult = await createGenreUseCase.execute(flow.buildRequest({...}));
flow.selectGenre(genreResult.genres[0]);

// Step 2: Generate character WITH genre context
const charResult = await createCharacterUseCase.execute(flow.buildRequest({...}));
// Verify genre was injected
expect(charResult.usedPrompt).toContain(flow.get('genre').name);
```

### Debug Logging

Integration tests generate LLM request logs in `logs/llm/vertex/requests/`:
- Enable via `process.env.DEBUG_LLM_REQUESTS = 'true'` (auto-enabled in tests/setup.ts)
- Log files show full prompts, responses, tokens, and costs

---

## E2E Tests (Playwright)

Full documentation: [E2E-TESTING.md](./E2E-TESTING.md)

### Quick Overview

| Category | Tests | AI Calls | Credits |
|----------|-------|----------|---------|
| Primary E2E | 6 | Yes | Yes |
| Log Validation | 2 | Yes | Yes |
| UI/Navigation | 6 | No | No |
| Compliance | 2 | No | No |
| Debug | 5 | Varies | No |
| **Total** | **21** | | |

### Key E2E Tests

```bash
# Quick whiteboard test (recommended for validation)
npx playwright test whiteboard-simple.spec.ts --project=chromium --headed

# Full BookCreator flow
npx playwright test book-creator-full-flow.spec.ts --project=chromium --headed

# Section Creator flow
npx playwright test section-creator-flow.spec.ts --project=chromium --headed
```

### Legal routes — the four ways money flows back

```bash
npx playwright test tests/e2e/legal/ --project=chromium --workers=1
```

Withdrawal (Widerruf), termination under the terms (AGB-Kündigung) and account deletion, each against the real API routes and
the local database. **Serial (`--workers=1`)**: all cases share the same
fixed test account and would pull the data out from under each other
in parallel.

What they check is unusual for E2E tests: not the click path but the
**evidence**. The stored consent text, the date of receipt, the amount,
and for deletion above all what the deletion *survives*. A deletion test
that only checks that rows are gone would be just as satisfied if the evidence
went with them.

Test data: `tests/e2e/helpers/legal-flow-setup.ts`. Four pitfalls that carry
comments there because each cost half an hour while building it:

- **Zod rejects UUIDs that Postgres accepts.** The fourth group carries the
  variant; only 8/9/a/b are allowed. A `d` there fails at the API with
  a bare "Invalid UUID" while the seed looks flawless.
- **`bill_quota_balances`** has no total/used pair, only `credits`, and is
  unique over (user_id, period_start_date) — a second run on the same day
  collides without an upsert.
- **A test purchase (`is_test_mode = true`) is deliberately not refundable**
  (`carriedMoney` in `refund.service.ts`). Anyone who seeds one and expects a refund
  gets a confusing `nothing_refundable`.
- **New accounts need `account_status`** — since 01 Aug the default is
  `approved`; before that you ran into a 403 before any route was reachable.

**Real mail sending** is behind a switch so that the suite does not email a
human on every run — that only trains people to ignore the mails:

```bash
LEGAL_SEND_REAL_MAIL=1 npx playwright test tests/e2e/legal/ --workers=1 -g "real inbox"
```

The test **refuses to send** if anyone besides the test account would be
affected: the notice goes to all accounts without terms consent.

---

## Mocking

### Supabase Mock Helpers

```typescript
// tests/mocks/supabase.ts

// Create mock Supabase client
const mockClient = createMockSupabaseClient({
  user: { id: 'test-user-id' },
  tables: {
    user_quotas: { data: { credits_remaining: 100000 }, error: null },
    books: { data: { id: '123', title: 'Test Book' }, error: null },
  },
  rpc: {
    get_current_quota: { data: [{ credits_remaining: 100000 }], error: null },
  },
});

// Mock quota data helper
const quotaData = createMockQuotaData(100000, 'registered');
```

### Service Mocks

```typescript
// Mock a class-based service
vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: class MockUsageLoggerService {
    logUsageAndDeductCredits = vi.fn(() =>
      Promise.resolve({
        success: true,
        creditsDeducted: 100,
        creditsRemaining: 99900,
        costDollars: 0.001,
      })
    );
  },
}));
```

---

## Configuration

### Vitest (`vitest.config.ts`)

```typescript
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',          // DOM-Tests: `// @vitest-environment jsdom` als erste Zeile
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: [
      'tests/unit/**/*.test.ts',
      'tests/unit/**/*.test.tsx',
      'tests/api/**/*.test.ts',
      'tests/hooks/**/*.test.tsx',
      'tests/integration/**/*.test.ts'
    ],
    exclude: ['tests/e2e/**/*', 'node_modules/**/*'],
    coverage: {
      provider: 'v8',
      include: ['src/app/api/**', 'src/lib/quota/**', 'src/services/quota/**'],
    },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
});
```

**Test environment: `node` is the default, jsdom per file (since 2026-12-07).** One jsdom window per file was the bulk of the runtime: `tests/unit` needed 344 s wall, of which the "environment" phase added up to 1370 s across 8 cores. Now only the files that need a DOM carry `// @vitest-environment jsdom` as their first line — 132 of 591. They were selected in two steps: (1) all files that fail under `node` (123, mostly `document is not defined`); (2) a diagnostic run with traps on `window`/`document`/`navigator.*`, which found files that are green under `node` but whose **app code** branches on the environment (`typeof window`, `navigator.onLine` — 9 files, e.g. `readManifestSync`, everything via `i18n/config.ts`). Hits only in libraries (next, zod, supabase-js, axios) stayed on `node` — for server code that is the real runtime (cf. the axios adapter comment in `vitest.integration-llm.config.ts`).

**New test file:** if it renders (`render`, `renderHook`, `screen`), touches `window`/`document`/`localStorage` or tests client code that branches on `typeof window` → set the docblock. If it is missing, the file usually fails loudly; the silent case is the branching.

**`test:changed` and full runs.** Under `--changed`, Vitest selects all tests as soon as a changed file matches `forceRerunTriggers`. The Vitest default (`**/package.json/**`) fired on every `APP_VERSION` bump — but only in the main checkout, because `**` does not traverse the dot folder `.claude/` of the worktrees; the default for `vitest.config.*` never matched. Now: the triggers are `vitest.config.ts` + `tests/setup.ts` (absolute paths). Whether a change to `package.json`/`package-lock.json` is more than the version number is decided by `manifestChangedBeyondVersion` in `scripts/test-summary-format.js` from the diff — dependency or script changed ⇒ full suite, plain bump ⇒ only the import graph. If the graph selects nothing (docs, bump), the summary reports `No test ran — no test file matched.` with exit 0 instead of exit 1.

### Test Setup (`tests/setup.ts`)

```typescript
import { vi } from 'vitest';
import { config } from 'dotenv';
import { resolve } from 'path';
import { register } from 'tsconfig-paths';

// Load .env.local for integration tests
config({ path: resolve(process.cwd(), '.env.local') });
config({ path: resolve(process.cwd(), '.env') });

// Enable LLM debug logging for integration tests
process.env.DEBUG_LLM_REQUESTS = 'true';

// Register tsconfig paths for dynamic imports
register({ baseUrl: process.cwd(), paths: { '@/*': ['./src/*'] } });

// Mock next/headers
vi.mock('next/headers', () => ({
  cookies: vi.fn(() => ({
    getAll: vi.fn(() => []),
    get: vi.fn(() => undefined),
    set: vi.fn(),
  })),
}));

// Mock environment variables
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
```

---

## NPM Scripts

| Script | Command | Description |
|--------|---------|-------------|
| `test` | `vitest` | Run Vitest in watch mode |
| `test:unit` | `vitest run tests/unit` | Run unit tests once |
| `test:api` | `vitest run tests/api` | Run API tests once |
| `test:coverage` | `vitest run --coverage` | Run with coverage report |
| `test:e2e` | `playwright test` | Run E2E tests |
| `test:e2e:ui` | `playwright test --ui` | Run E2E with UI |
| `test:e2e:headed` | `playwright test --headed` | Run E2E visible |
| `test:all` | `vitest run && playwright test` | Run all tests |

---

## TDD Workflow

1. **Write failing test first**
   ```bash
   npm run test:unit -- --watch
   ```

2. **Implement minimal code to pass**

3. **Refactor while tests stay green**

4. **Commit with test passing**

### Example TDD Flow

```typescript
// 1. Write test first (RED)
it('calculates cost correctly', async () => {
  const result = await calculator.calculate('claude-sonnet', 1000, 500);
  expect(result.totalCostDollars).toBe(0.0105);
});

// 2. Run test - FAILS

// 3. Implement code (GREEN)
async calculate(model, input, output) {
  const pricing = await this.getModelPricing(model);
  return {
    totalCostDollars: (input / 1000000 * pricing.input) + (output / 1000000 * pricing.output)
  };
}

// 4. Run test - PASSES

// 5. Refactor (if needed)
```

---

## Coverage Targets

| Category | Target | Current |
|----------|--------|---------|
| Unit Tests | 80% | - |
| API Routes | 90% | - |
| Services | 70% | - |

Run coverage report:
```bash
npm run test:coverage
```

---

## Troubleshooting

### Common Issues

**"Module not found" in tests**
- Check `@/` alias is configured in `vitest.config.ts`
- Verify import path matches actual file location

**"vi.mock is not a function"**
- Ensure `vitest` is properly installed
- Check `globals: true` in vitest config

**Supabase mock not working**
- Use `vi.mocked(createClient).mockResolvedValue(mockClient as never)`
- Mock must be defined BEFORE importing the tested module

**Async test timing out**
- Increase timeout: `it('test', async () => {...}, 10000)`
- Check for unresolved promises

---

## Adding New Tests

### Checklist for New API Route

1. [ ] Create test file: `tests/api/[route-name].test.ts`
2. [ ] Mock `@/lib/supabase/server`
3. [ ] Test success case (200)
4. [ ] Test error cases (400, 401, 403, 500)
5. [ ] Test edge cases (empty data, invalid input)
6. [ ] Verify headers (Content-Type, Cache-Control)

### Checklist for New Unit Test

1. [ ] Create test file: `tests/unit/[module]/[file].test.ts`
2. [ ] Mock external dependencies
3. [ ] Test happy path
4. [ ] Test error handling
5. [ ] Test edge cases
6. [ ] Test type validation (if applicable)

---

## Architecture Notes for Testing (2025-12-18)

### Server-First Data Architecture

The app uses a **server-first architecture** - no sensitive data is stored in localStorage:

| Data Type | Storage | Test Implications |
|-----------|---------|-------------------|
| Book Data | Server + React State | E2E tests need authenticated user with server data |
| Whiteboard Session | In-Memory Context | Data lost on page refresh - test flows must be continuous |
| User Preferences | localStorage | Theme, lang, consent - can be mocked |

### WhiteboardSessionContext

The whiteboard flow uses an **in-memory context** (`WhiteboardSessionContext`):
- Data is NOT persisted to localStorage
- Session lost on page refresh (by design)
- E2E tests must complete the flow without refresh
- Mock data is auto-generated if no session exists

### Testing Whiteboard Flow

```typescript
// E2E: Whiteboard tests must be continuous (no page refresh)
// The validateBookCreatorHandoff helper checks server state, not localStorage

await test.step('Whiteboard flow', async () => {
  // Start session → conversation → extraction → prompts → naming
  // All in one continuous test - no refresh between steps
});
```

---

## Related Documentation

- [E2E Testing Guide](./E2E-TESTING.md) - Detailed Playwright documentation