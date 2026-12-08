# Live-LLM Integration Tests (R42)

End-to-end validation of every `/initiate` LLM route through the
`LLMJobOrchestrator` pipeline against a **real LLM** and the **local
Supabase Docker DB**. Tests assert:

- HTTP 200 on initiate, jobId returned, status='pending'
- Worker reaches `completed`, `result_data` validates against the route's schema
- `credits_actual ≤ credits_reserved` (worst-case bound holds)
- Balance drops by ~`credits_actual` (±1 for known SQL CEIL/ROUND quirk)
- `bill_usage_logs` + `bill_credit_ledger` entries match the deduction

## Run

Default model: **SimpleTier `superBudget`** (cheapest EU-hosted Gemini variant — currently `gemini-3.1-flash-lite-preview`). Centralized in `tests/helpers/test-models.ts` as `MOCK_MODELS.superBudget`; updating to a new model is a one-line change. Full suite costs ~$0.05 per run.

```bash
INTEGRATION_TEST_LLM=true \
  GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
  GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
  npm run test:integration:llm
```

The npm script pre-sets `INTEGRATION_TEST_LLM=true`, so on a Bash shell:

```bash
npm run test:integration:llm
```

The tests **skip silently** when:

- `INTEGRATION_TEST_LLM` is not `true`
- `GOOGLE_CLOUD_PROJECT` or `GOOGLE_APPLICATION_CREDENTIALS` is missing
- Local Supabase Docker is not reachable (`http://127.0.0.1:54321`)

That means they don't run during `npm run test:changed` or other CI
suites — only on explicit invocation.

## File layout

```
tests/integration/llm-routes/
  _shared/
    initiate-route-helper.ts    runInitiateLiveTest, balance/cleanup,
                                preconditions, admin Supabase client
    test-fixture.ts             setupLiveLLMSuite, ctx, fixtureBookData
  routes/                       Per-domain Coverage A — Happy Path
    book-creator.live.test.ts   12 routes (genre, character, ...)
    simple-llm.live.test.ts     7 routes (thumbnail, synonym, ...)
    world-lore.live.test.ts     2 routes
    seo.live.test.ts            2 routes
    whiteboard.live.test.ts     5 active + 5 skipped (need fixture)
    voice.live.test.ts          0 active (covered in flows/preValidate-gates)
    moment-video.live.test.ts   1 route
    adventure.live.test.ts      2 pipelines (LITE + ADVANCED build, end-to-end)
  flows/                        Cross-cutting test categories
    credit-lifecycle.live.test.ts    B + D — pre-deduction + ledger
    insufficient-credits.live.test.ts C — 402 single + pipeline
    idempotency.live.test.ts          F — 60s window same-jobId
    preValidate-gates.live.test.ts   J — voice 409/422 sync gates
```

## Test Matrix Coverage

| # | Category | File | Status |
|---|----------|------|--------|
| A | Happy Path (per route) | `routes/*.live.test.ts` | 27 routes covered |
| B | Pre-deduction visible mid-flight | `flows/credit-lifecycle.live.test.ts` | ✓ |
| C | Insufficient credits → 402 | `flows/insufficient-credits.live.test.ts` | ✓ single + pipeline |
| D | Commit + ledger | `flows/credit-lifecycle.live.test.ts` | ✓ |
| E | LLM failure → full refund | `flows/llm-failure-refund.live.test.ts` | ✓ (no charge on failure) |
| F | Idempotency 60s window | `flows/idempotency.live.test.ts` | ✓ |
| G | Pipeline live full-run | `flows/pipelines.live.test.ts` | ✓ (Story-Spark + Auto-Pilot) |
| H | Pipeline mid-failure refund | `flows/pipeline-mid-failure.live.test.ts` | ✓ |
| I | Domain persistence failure → refund | `flows/domain-persistence-failure.live.test.ts` | ✓ (no charge on failure) |
| J | preValidate gates (409/422) | `flows/preValidate-gates.live.test.ts` | ✓ |

## Routes not yet covered

The following routes need fixture-builders before they fit Coverage A:

- **section-wizard** (6 routes — beats, drafts, critique, rewrite, rewrite-focused, summary): need a `cnt_book_sections` row with `selected_draft.content` for the wizard to read.
- **illustration** (additional routes — describe-image, discover-image-elements, generate-moment-prompt, interpolate-prompts, translate-protagonist): need image storage paths or pre-extracted moments. The 10 routes already in `routes/illustration.live.test.ts` are covered.

R105 closed (2026-04-30): `simple-llm` (7 routes incl. book-summary), `voice` (suggest-style, parse, cast — all happy-paths), `moment-video/generate-prompt`, `whiteboard/rename-entity` (bookTitle case), `preValidate-gates` (J1+J2), and `insufficient-credits` C2 (Pipeline) all now use `createSimpleLlmTestBook()` from `_shared/test-fixture.ts` — no more hardcoded book/section IDs. Optional flags `withVoiceConfig`, `withCharacterEntities`, `withWhiteboardConcept` cover the more demanding setups.

The remaining uncovered routes are still **smoke-tested** by `tests/api/ai/lj07-initiate-routes.test.ts` (auth + body schema gates) and **manually E2E-tested** by users.

## Known SQL inconsistencies

`commit_credits` uses `CEIL(cost * 100000)` for `sys_jobs_llm.credits_actual`,
while `log_usage_and_deduct_credits` uses `ROUND(cost * 100000)` for the
actual balance debit. This produces an off-by-1 in some cases. Tests
tolerate ±1. A follow-up should harmonise the two functions.

## Cost summary

| Run | LLM Calls | ~Cost |
|---|---|---|
| `routes/book-creator.live.test.ts` | 12 | $0.012 |
| `routes/simple-llm.live.test.ts` | 7 | $0.007 |
| `routes/whiteboard.live.test.ts` | 5 | $0.005 |
| `routes/world-lore.live.test.ts` | 2 | $0.002 |
| `routes/seo.live.test.ts` | 1 | $0.001 |
| `routes/moment-video.live.test.ts` | 1 | $0.001 |
| `routes/adventure.live.test.ts` | 6 (LITE 3 + ADVANCED 3) | $0.03-0.07 |
| `flows/credit-lifecycle.live.test.ts` | 1 | $0.001 |
| `flows/idempotency.live.test.ts` | 1 | $0.001 |
| `flows/insufficient-credits.live.test.ts` | 0 | — |
| `flows/preValidate-gates.live.test.ts` | 0 | — |
| **Total full run** | ~33 | **~$0.07** |
