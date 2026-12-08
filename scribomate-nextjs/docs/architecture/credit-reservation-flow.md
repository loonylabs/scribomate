# Credit Reservation Flow

Full-picture documentation of the pre-deduction and top-up pattern for `sys_jobs_pipeline` and `sys_jobs_llm`. Complements [`llm-jobs.md`](./llm-jobs.md) with the money path.

---

## 1. Two pots, two lifecycles

```
bill_quota_balances.credits             ─── user wallet (real balance)
bill_quota_balances.reserved_credits    ─── holds for running jobs

sys_jobs_pipeline.credits_reserved      ─── pipeline pot
sys_jobs_llm.credits_reserved           ─── per-child pot (inside a pipeline)
sys_jobs_llm.credits_actual             ─── credits actually consumed
```

The user wallet `credits` is the only source of true movement. `reserved_credits` are temporary holds — at job end they move either into `credits_actual` (through `commit_credits`) or back into the available budget (through `refund_credits`).

---

## 2. Pre-deduction pattern (pipeline)

```
1. POST /initiate
   └─→ estimateCredits(input) computes the worst-case sum
       (all expected child calls × max_tokens × output price)
   └─→ create_pipeline_with_reservation:
       - balance.reserved_credits += estimate
       - pipeline.credits_reserved = estimate
       - pipeline.status = 'pending'

2. Worker starts the pipeline
   └─→ Phase 1, Phase 2, ...
       └─→ Per LLM call: spawnLLMJob(...)
           └─→ spawn_pipeline_child_llm_job:
               - pipeline.credits_reserved -= child_estimate
               - INSERT sys_jobs_llm (credits_reserved = child_estimate)
           └─→ Provider call runs
           └─→ commit_credits(actual_cost):
               - balance.reserved_credits -= child_estimate (release hold)
               - balance.credits -= actual_cost  (real deduct)
               - child.credits_actual = actual_cost
               - child.credits_reserved = 0
               - Difference (estimate - actual) stays in the user wallet (refund)

3. Pipeline ends:
   └─→ Success:   refund_credits on the remaining pipeline pot
       Failure:   refund_credits on the remaining pipeline pot
                  (what was already booked via commit_credits stays booked)
```

**Important:** Refunds from child commits do NOT go back into `pipeline.credits_reserved` but directly into the user wallet. The pipeline pot is therefore monotonically decreasing per spawn.

---

## 3. Worst-case formula

```ts
// scribomate-nextjs/src/lib/services/jobs/creditReservation.ts
const credits = Math.ceil(
  maxTokens * TOKEN_BUFFER_FACTOR * outputPerMillion * (CREDITS_PER_DOLLAR / 1_000_000)
);
// = maxTokens × 0.7 × outputPerMillion × 0.1
```

| Constant | Value | Why |
|-----------|------|-------|
| `TOKEN_BUFFER_FACTOR` | `0.7` | 95th-percentile coverage — in practice LLMs rarely emit more than ~70% of `maxTokens`. Was `0.5` before May 2026 (too tight, combined with an estimate-vs-spawn mismatch → `whiteboard-reservation-drift` crash). Briefly set to `1.0` (too conservative, double credit locks). Landed on `0.7` because the defense in depth (`top_up_pipeline_reservation`) catches drift — we do not have to reserve up to the model limit per call. |
| `CREDITS_PER_DOLLAR` | `100_000` | $1 = 100,000 credits (internal exchange rate) |
| `DEFAULT_OUTPUT_PRICE_PER_MILLION` | `5.0` | Fallback when `cfg_models.capabilities.pricing` is missing |

Plus a 10% safety buffer at pipeline level (`Math.ceil(total * 1.1)`) for mode-mix variability.

---

## 4. Single source of truth: `resolveModelForUseCase`

**Critical invariant:** The estimate path and the spawn path MUST use the same helper for model resolution, otherwise the reservation drifts.

```ts
// scribomate-nextjs/src/shared/config/usecase-model-resolver.ts
resolveModelForUseCase(useCase, ctx) =>
    ctx.useCaseOverrides[useCase]?.model
  ?? ctx.contentModel
  ?? getDefaultModelForUseCase(useCase)
```

Used by:

- `WhiteboardAgentPipelineOrchestrator.estimateCredits` (pre-flight)
- `resolveUseCaseOverrides` (spawn path in `phases/*`)

If a new pipeline orchestrator allows per-use-case overrides, its `estimateCredits` MUST also go through this helper.

The property test `tests/unit/jobs/orchestrators/whiteboard-pipeline-estimate.test.ts` is the regression guard for this invariant.

---

## 5. Defense in depth: `top_up_pipeline_reservation`

If the estimate drifts anyway (new use case forgotten, pricing cache stale, token-buffer error), the top-up mechanism kicks in:

```sql
-- supabase/migrations/20260501100000_top_up_pipeline_reservation.sql
top_up_pipeline_reservation(p_user_id, p_pipeline_id, p_amount)
  IF balance.available >= p_amount AND pipeline.status NOT IN ('completed','failed'):
    balance.reserved_credits += p_amount
    pipeline.credits_reserved += p_amount
    return success
```

Called automatically in `PipelineJobOrchestrator.spawnChild` on reject `"Parent reservation exhausted"`. One top-up = one WARN log → drift signal for monitoring (every top-up means the estimate was wrong). No top-up means the system is healthy.

The user's total charge does not change — `commit_credits` caps per child at the child reserve. A top-up only grows the hold, not the real consumption.

Lock order (deadlock-free):
1. `bill_quota_balances` active period (FOR UPDATE)
2. `sys_jobs_pipeline` (FOR UPDATE)

Identical to `reserve_credits`.

---

## 6. Backwards compatibility: `contentModel` vs. `useCaseOverrides`

`contentModel` (single string) is the legacy path. `useCaseOverrides` (per-use-case map) is the new one. The resolver knows both:

```
useCaseOverrides[uc].model  >  contentModel  >  default
```

`contentModel` is _not_ deprecated, since pipelines like Story Spark use a single user-chosen model — no per-use-case granularity needed. But: every new orchestrator that allows per-use-case overrides should go through `resolveModelForUseCase` in the estimate.

---

## 7. Failure recovery (whiteboard-specific)

If a whiteboard pipeline fails mid section writing:

1. The pipeline stays behind with `status='failed'`
2. `bill_quota_balances.reserved_credits` is refunded completely (`markJobPipelineFailed`)
3. `book_data.book.whiteboardStoryConfig.generatedAt` is set (the concept exists)
4. `cnt_book_sections` is empty

The frontend (`useBookPipeline`) adopts the failed job within a 24h window. The sidepanel shows an error banner with two CTAs:

- **"Abschnitte erneut erstellen"** ("Recreate sections") → calls `start()` with `pipelineMode='sections-only'`, which skips the story phase (concept reused from `book_data`). Saves the concept costs.
- **"Von vorne beginnen"** ("Start over") → opens the config modal in the original mode, the user decides anew.

The `'sections-only'` pipeline mode is intended only for this retry path and is not offered in the user-facing modal.
