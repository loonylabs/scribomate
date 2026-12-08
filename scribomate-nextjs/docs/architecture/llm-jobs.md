# LLM Jobs — Architecture (R42)

Full-picture documentation for the post-R42 pattern. If you build a new LLM endpoint, a new pipeline or a frontend consumer, this is the truth.

---

## 1. Three-table model

```
sys_jobs_export      — File generation (PDF, TTS, TTI, video, audio master)
                       Own orchestrator (ExportJobOrchestrator), not
                       part of this documentation — see R106 for consolidation.
                       
sys_jobs_pipeline    — Multi-step LLM orchestration (Story Spark, Whiteboard-AP)
                       There is NO FK on sys_jobs_pipeline.parent;
                       every pipeline is top-level. Children are sys_jobs_llm
                       rows with a pipeline_id column.

sys_jobs_llm         — Atomic LLM calls (standalone OR pipeline children)
                       pipeline_id (FK, nullable) → sys_jobs_pipeline.
                       use_case + prompt_hash + status define idempotency.
```

All three tables have an identical lifecycle state machine: `pending → running → completed | failed`. The pre-deduction pattern + realtime subscription are symmetric. Nevertheless: separate tables for a clear separation of responsibility (export ≠ LLM, pipeline ≠ single call).

---

## 2. Orchestrator hierarchy

```
PipelineJobOrchestrator<TInput>             ─┐
  ├── StorySparkPipelineOrchestrator         │  Concrete subclasses
  └── WhiteboardAgentPipelineOrchestrator   ─┘  per pipeline kind

LLMJobOrchestrator                          ──── Single LLM calls (routes)

runStandaloneLLMJob(...)                    ──── Function for ad-hoc LLM calls
                                                  outside routes (e.g.
                                                  thumbnail sub-call in the export
                                                  worker, phase 4 closure sweep)

runLLMJobLifecycleOnExistingJob(...)        ──── Shared lifecycle helper:
                                                  mark-running → executeLLMCall
                                                  → domainPersistence
                                                  → commit_credits
                                                  → markJobLLMCompleted/Failed.
                                                  Used by all three
                                                  consumers above.
```

`runLLMJobLifecycleOnExistingJob` is the single source of truth for the worker path. If you build your own lifecycle sequence somewhere, you are doing something wrong — extract a hook for the variation instead.

**Files:**
- `src/lib/services/jobs/PipelineJobOrchestrator.ts`
- `src/lib/services/jobs/LLMJobOrchestrator.ts`
- `src/lib/services/jobs/jobHelpers.ts` (`runLLMJobLifecycleOnExistingJob`, `runStandaloneLLMJob`, `markJobLLMCompleted`, `markJobLLMFailed`)
- `src/lib/services/jobs/orchestrators/StorySparkPipelineOrchestrator.ts`
- `src/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator.ts`

---

## 3. Pre-deduction (credit reservation)

**Promise:** The user loses no credits through a connection kill, container crash or provider failure. The company bears the provider cost in those rare cases.

### Three RPCs

| RPC | When | Effect |
|---|---|---|
| `reserve_credits(user_id, amount)` | Implicitly via `create_*_with_reservation` on job insert | `bill_quota_balances.reserved_credits += amount`, atomic |
| `commit_credits(job_id, actual_amount)` | In the worker AFTER a successful LLM call + successful `domainPersistence` | `reserved -= reserved_for_job; credits -= actual` (capped at reserved); ledger entry |
| `refund_credits(job_id)` | In the worker ON failure (before `markJobLLMFailed`) | `reserved -= reserved_for_job`; ledger entry |

### Atomic create-with-reservation

```sql
-- create_llm_job_with_reservation(p_user_id, p_use_case, p_prompt_hash, p_credits, …)
--   → INSERT sys_jobs_llm + UPDATE bill_quota_balances in ONE transaction
--   → RETURNS (job_id, already_existed BOOLEAN)
--   → catches unique_violation on (user, use_case, prompt_hash) WHERE active
--      → returns the existing job_id with already_existed=TRUE
```

Symmetric: `create_pipeline_with_reservation(p_user_id, p_kind, p_input_hash, …)`.

### Reservation factor

`reserved_credits = Math.ceil(maxTokens × outputPerMillion × 0.05)`

We deliberately reserve worst case (50% of the `maxTokens × 1.0` factor). The factor is chosen as a safe upper bound — `commit_credits` then only takes `actual_amount`, the rest goes back. An empirical validation of the factor is pending.

### Pipeline reservation

The pipeline worst case is reserved once at pipeline start. Every child LLM call:
1. Own `commit_credits` from the pipeline pool (not from the user balance)
2. The reservation pool shrinks after every child
3. At pipeline end: `refund_credits` for the rest of the pool

Consequence: A pipeline cannot abort mid-run because of quota — the reservation covers it completely. For the mid-failure refund logic see `tests/integration/llm-routes/flows/pipeline-mid-failure.live.test.ts`.

**Files:**
- `src/lib/services/jobs/creditReservation.ts` (`calculateWorstCaseCredits`)
- `supabase/migrations/<lj01>_*.sql` (columns, triggers, RPCs)

---

## 4. Idempotency

### 60 s application window

`findActiveSimilarLLMJob(user_id, use_case, prompt_hash)` and `findActiveSimilarPipelineJob(user_id, kind, input_hash)` search for active jobs with:
- the same `(user_id, use_case|kind, hash)`
- `status IN ('pending','running')`
- `created_at >= now() - 60s`

On a hit → return the existing job id (fast path), no second reserve, no second LLM call.

### DB-level race-loser layer (R104+R73)

Partial unique index on `sys_jobs_llm` and `sys_jobs_pipeline`:
```sql
CREATE UNIQUE INDEX … ON sys_jobs_llm (user_id, use_case, prompt_hash)
WHERE status IN ('pending', 'running');
```

On truly concurrent INSERTs (two requests within 100 ms) the `create_*_with_reservation` RPC catches `unique_violation` and returns the existing job with `already_existed=TRUE`. Double click = guaranteed one job.

### Hash strategy

`hashJSON(value)` in `src/lib/services/jobs/idempotency.ts` — stable SHA-256 with normalised object key order. `{a:1,b:2}` and `{b:2,a:1}` hash identically.

### Semantic edge case

Within 60 s after a `failed` job with the same input: the lookup ignores it (status not in `(pending,running)`), a new job is started. The lookup blocks only **active** duplicates, not finished ones. Retry after an error works.

**File:** `src/lib/services/jobs/idempotency.ts`

---

## 4b. preValidate hook + cache-hit short-circuit (R91)

Optional hook, runs synchronously after auth + schema validation, **before** anything is reserved or written:

```typescript
preValidate: async (input, userId, supabase) => {
  // Outcome 1: proceed
  return { kind: 'ok' };

  // Outcome 2: short-circuit (no job row, no reservation, no charge)
  return {
    kind: 'short-circuit',
    status: 200,    // or 409, 422, … for business gates
    body: {...},    // is sent verbatim to the caller
  };
}
```

**Two use cases:**

1. **Business gates** — abort before the LLM call if preconditions do not hold (e.g. `voice-assignments/cast` with `UNKNOWN_SPEAKERS` → 409, `seo/series/generate` with `Series not found` → 404). The body is a normal error shape.

2. **Cache hit (R91)** — if a previous call has already produced a result for an identical state, return it synchronously. The body follows the `JobInitiateCachedResponse` discriminator variant:

   ```typescript
   import { buildCachedShortCircuit } from '@/lib/services/jobs/cachedShortCircuit';

   preValidate: async (input, userId, supabase) => {
     const cache = await checkWhiteboardSessionCache<BlurbData>(
       supabase, input.sessionId, userId, 'blurb',
     );
     if (cache.hit) {
       return buildCachedShortCircuit<Result>({ blurb: cache.data });
     }
     return { kind: 'ok' };
   };
   ```

   `JobInitiateResponse` is a **discriminated union**:
   - **Job variant** (default): `{ success: true, jobId, status, estimatedCredits, alreadyRunning? }`
   - **Cached variant** (R91): `{ success: true, cached: true, data, estimatedCredits: 0, quotaInfo: { creditsUsed: 0, costDollars: 0 } }`

   The frontend helper `postViaJobPipeline` recognises the `cached: true` discriminator after the POST `/initiate` and resolves immediately with `JobPipelineResult.isCached = true` — **no** realtime subscribe, **no** status polling. Frontend hooks (`useBlurbGeneration`, `useStoryPreview`) read `r.isCached` and suppress success toasts on cache hits.

**Orthogonal to idempotency:** The 60 s application window (see §4) deduplicates *parallel* identical requests via `prompt_hash`. A cache hit deduplicates *repeated* requests against the same user-visible state (e.g. conversation length unchanged). The two mechanisms do not collide — the cache check runs BEFORE the idempotency lookup.

**Helper library:**
- `src/lib/services/jobs/cachedShortCircuit.ts` — generic `buildCachedShortCircuit<T>(data)`
- `src/lib/services/whiteboard/sessionCache.ts` — domain-specific `checkWhiteboardSessionCache<T>` for the `sess_whiteboard.generated_content` pattern

Other domains that need an analogous cache pattern write their own cache lookup helper and use `buildCachedShortCircuit` for the response shape.

### When to cache — and when NOT (decision checklist)

The pattern is **opt-in by intent**, not by default. For a new /initiate route the guiding question is:

> If the user clicks again in 5 minutes without a state change — should they get a **new** result or **the old one**?

**Cache YES if all three apply:**
1. **Deterministic re-run** — same input state → same meaningful result. Re-generation would produce equivalent output, only costs credits.
2. **Clear state key** — there is an unambiguous "nothing has changed" signal (`conversationCount`, section content hash, `book_data.book.updatedAt`, …) that can be checked without heuristics.
3. **60 s idempotency is not enough** — the user naturally clicks the same button even after minutes/days (e.g. "show blurb" on modal reopen).

**Cache NO for (common patterns):**
- **Variance desired** — the user wants "different suggestions" on re-click (e.g. `generate-genre`, `generate-character`, all book-creator options routes, cover concept). A cache would be a UX anti-pattern.
- **Refinement workflow** — the user changes sub-inputs between clicks without that being visible in a trivial state key (e.g. SEO keywords, section wizard critique iteration).
- **One-shot operation** — clicked only once per lifetime anyway, the 60 s idempotency window is enough (translation, cover variant pick).
- **State key too fragile** — there is a theoretical key, but the user can change the state unnoticed (e.g. section content via client-side edit without a server round trip). A cache hit on stale state is worse than no cache.

**Actual distribution in the codebase (as of R91):**
- 2 routes opt in: `whiteboard/generate-blurb` + `whiteboard/generate-story-preview`
- ~3-4 routes would be defensible candidates (`whiteboard/analyze-story`, `whiteboard/extract-dna`, `book-summary/generate`) — not implemented because no hot path
- ~45 routes deliberately without a cache — variance is the feature

When unsure: **no cache**. It is always easier to add a cache later than to remove it when users complain "why don't I get a different variant every time".

---

## 5. Domain persistence hook

Order in the worker (atomicity-relevant):

```
1. mark-running        UPDATE sys_jobs_llm SET status='running', started_at=now()
2. executeLLMCall      Provider call (Vertex/Anthropic/OpenAI/...)
                       → on throw: refund_credits + markJobLLMFailed → STOP
3. domainPersistence   Optional: write to cnt_books, cnt_book_sections, …
                       → on throw: refund_credits + markJobLLMFailed → STOP
                       Master plan decision #12: the user is NOT charged
4. commit_credits      RPC: reserved -= reserved_for_job, credits -= actual
                       → on throw: WARN log + markJobLLMFailed (user possibly
                          already charged, but the job shows failed)
5. markJobLLMCompleted UPDATE sys_jobs_llm SET status='completed', result_data,
                       cost_dollars, credits_actual, completed_at
```

**Atomicity guarantee:** If `domainPersistence` goes through, the domain data is committed. If `commit_credits` goes through afterwards, the bill is committed. If `markJobLLMCompleted` crashes afterwards (extremely rare), the job stays on `running` — the stuck cron cleans up after 10 min. The domain data is committed though → the user sees the result on refresh anyway.

**Race note in the pipeline orchestrators:** Read-merge-write on `cnt_books.book_data` without transaction wrapping is acceptable: Story Spark creates the book in the same session (no pre-existing state); the Whiteboard auto-pilot blocks the UI during the pipeline. Realistic race window = 0. If a bug ever shows up in prod, the fix is optimistic locking via an `book_data->>'updatedAt'` check.

---

## 6. Frontend pattern A vs pattern B

Both use a realtime subscription on the job row. The difference is where in the stack the job state machine lives.

### Pattern A — service layer (`postViaJobPipeline`)

```ts
// src/lib/services/runLLMJob.ts
const { data, quotaInfo } = await postViaJobPipeline<MyResult>(
  '/api/ai/genre/create/initiate',
  body,
  { context: 'genre-create' },  // optional context for logger
);
```

- Service or hook calls it, gets a promise back
- Internally: POST `/initiate` → realtime subscribe (subscribe-first race close) → waits for the terminal state
- Default 5-min timeout
- On timeout: `JobBackgroundError(jobId)` + global toast "Running in the background, a refresh in 1-2 min shows the result" — the backend worker runs through cleanly
- Used by: `bookCreator.service.ts`, `sectionCreator.service.ts`, whiteboard hooks (blurb, preview, intelligence), translation service, cover service, …

**Advantage:** The caller code looks like a normal `await fetch(...)`. The realtime complexity is encapsulated. ~85% of all user-visible LLM calls.

### Pattern B — hook layer (`useJob<T>`, `usePipelineJob<TViewModel>`)

```ts
// src/lib/hooks/jobs/useJob.ts (single LLM)
const { status, result, error, start } = useJob<MyResult>('/api/ai/genre/create/initiate');

// src/lib/hooks/jobs/usePipelineJob.ts (pipeline with mapper)
const vm = usePipelineJob<StorySparkViewModel>(pipelineId, storySparkMapper, {
  resumeForBookId: bookId,  // mid-pipeline refresh resumes
});
```

- The hook owns the realtime subscription + state updates
- Mid-pipeline resume only in pattern B (the `resumeForBookId` option looks up `sys_jobs_pipeline` on mount)
- Visibilitychange listener for tab reconnect
- Used by: pipelines (Story Spark, Whiteboard-AP), JobStatusBanner, genre UI, chapter auto-generation

**Advantage:** The UI has direct access to the job phases, reconnect works, background-tab resume is transparent. Disadvantage: more UI code, not sensible for every bulk caller.

### Pipeline mapper pattern (R103)

`usePipelineJob<TViewModel>` is generic. Per pipeline kind there is a **pure** mapper function `(pipelineRow, childrenRows) => TViewModel`:

```ts
// src/lib/services/storySpark/storySparkMapper.ts
// src/lib/services/agent/whiteboardAgentMapper.ts
```

Mappers are pure functions — no side effects, no API calls. Easy to test. The UI binds the view model to components.

---

## 7. Worker background behaviour (browser-close resilience)

**Master plan promise #5:** The user closes the browser → the worker keeps running on the server → reconnect shows the advanced state.

### Three mechanisms

| Mechanism | Where | When |
|---|---|---|
| Background toast | `runLLMJob.ts` timeout branch | The frontend promise has waited 300 s, the backend is still at it. Toast: "Running in the background, refresh shows the result" |
| Stale check on initiate | `LLMJobOrchestrator.handle` | User trigger: before INSERT check whether an older stuck job of this use-case hash exists, clean it if necessary |
| `pg_cron` (every 5 min) | `recover_stuck_jobs()` RPC | Belt: all jobs `WHERE status='running' AND now() - started_at > 10 min` are set to `failed` + refunded |

### What actually happens after the 300 s frontend timeout

1. `postViaJobPipeline` rejects with `JobBackgroundError`
2. Global toast: "Running in the background …"
3. The caller's `try/catch` reacts as to a failed call (loading spinner off, state reset)
4. The backend worker keeps running, domain persistence + commit credits happen regularly
5. The user refreshes the page → the result is in the DB cell, the normal load path shows it

Single-LLM resume (analogous to pipeline `resumeForBookId`) would be overkill — the edge case is rare enough that "user refreshes and sees the result" is acceptable UX.

---

## 8. Live LLM test suite

**Path:** `tests/integration/llm-routes/`. Standard model: SimpleTier `superBudget` (centralised in `tests/helpers/test-models.ts` as `MOCK_MODELS.superBudget`, ~$0.05/full run). User-invoked, never automatically in CI.

```bash
INTEGRATION_TEST_LLM=true \
  GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
  GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
  npm run test:integration:llm
```

Coverage matrix:
- **A** Happy path per route (`routes/*.live.test.ts`)
- **B+D** Pre-deduction + ledger (`flows/credit-lifecycle.live.test.ts`)
- **C** Insufficient credits 402 (`flows/insufficient-credits.live.test.ts`)
- **E** LLM failure → full refund (`flows/llm-failure-refund.live.test.ts`) — decision #12, R42 pre-prod audit
- **F** Idempotency 60 s + race loser (`flows/idempotency.live.test.ts`)
- **G** Pipeline live full run (`flows/pipelines.live.test.ts`)
- **H** Pipeline mid-failure refund (`flows/pipeline-mid-failure.live.test.ts`)
- **I** Domain persistence failure → refund (`flows/domain-persistence-failure.live.test.ts`) — decision #12
- **J** preValidate gates 409/422 (`flows/preValidate-gates.live.test.ts`)

`runInitiateLiveTest({ resultSchema, creditsActualRange, domainAssertion?, … })` is the central helper. Mock throw via `vi.spyOn(useCase, 'execute').mockRejectedValue(...)` is the idiomatic pattern for failure tests.

---

## 9. Security tests (CI)

| File | Protection |
|---|---|
| `tests/unit/ci/no-legacy-patterns.test.ts` | Forbids `withQuotaTracking`, `trackAgentLLMCall`, `useLLMJobs*` imports in the src/ tree. Whitelist=null (hard ban). |
| `tests/unit/ci/no-polling-loops.test.ts` | Forbids new `setInterval` for job status. The whitelist contains documented legitimate places (export worker, admin tools). |

If a test fails: that is intentional. Revert the import or extend the whitelist only with an explicit justification comment.

---

## 10. Related documentation

- [`credit-reservation-flow.md`](./credit-reservation-flow.md) — money path: reservation, top-up, drift
- [`scribomate-nextjs/tests/integration/llm-routes/README.md`](../../tests/integration/llm-routes/README.md) — live suite coverage matrix

---

**Last change:** 2026-04-30 (R42 pre-prod audit cleanup)
