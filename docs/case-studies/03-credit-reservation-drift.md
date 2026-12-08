# 3. The estimate and the spender resolved models differently

| | |
|---|---|
| **Area** | Credit reservation for multi-step AI pipelines |
| **When** | End of April and 1 May 2026, during the move of all AI calls to the job system |
| **Code** | [`usecase-model-resolver.ts`](../../scribomate-nextjs/src/shared/config/usecase-model-resolver.ts), [`creditReservation.ts`](../../scribomate-nextjs/src/lib/services/jobs/creditReservation.ts), [`WhiteboardAgentPipelineOrchestrator.ts`](../../scribomate-nextjs/src/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator.ts), [`20260501100000_top_up_pipeline_reservation.sql`](../../scribomate-nextjs/supabase/migrations/20260501100000_top_up_pipeline_reservation.sql) |
| **Tests** | [`whiteboard-pipeline-estimate.test.ts`](../../scribomate-nextjs/tests/unit/jobs/orchestrators/whiteboard-pipeline-estimate.test.ts), [`adventure-build-estimate.test.ts`](../../scribomate-nextjs/tests/unit/jobs/orchestrators/adventure-build-estimate.test.ts), [`adventure-prep-estimate.test.ts`](../../scribomate-nextjs/tests/unit/jobs/orchestrators/adventure-prep-estimate.test.ts), [`top-up-pipeline-reservation.test.ts`](../../scribomate-nextjs/tests/integration/db/top-up-pipeline-reservation.test.ts), [`estimators.test.ts`](../../scribomate-nextjs/tests/unit/quota/estimators.test.ts), live: [`pipelines.live.test.ts`](../../scribomate-nextjs/tests/integration/llm-routes/flows/pipelines.live.test.ts) |

## Context

A pipeline (for example the Whiteboard auto-pilot: conversation rounds, reflection, story concept, then
one call per chapter) reserves its worst-case cost when it starts. Each model call inside it is spawned
as a child job that takes its own reservation out of the pipeline's pool through a database function;
the function refuses when the pool is too small. The user can override the model per step, for example a
premium model for the concept and a cheap one for the chapters. A worst-case figure is
`maxTokens × buffer × output price of the model`, so the model each step will run on is part of the
estimate.

## Problem

Pipelines stopped part-way with `Parent reservation exhausted (have N, need M)`. One run with a
premium concept and cheap chapters died at chapter 9 of 10. Two separate bugs produced the same symptom,
in opposite directions:

1. **The spender over-reserved.** Found by the first live pipeline tests: the phase code resolved the
   user's model override for the actual call but did not pass it to the spawn function, which fell back to
   the use case's default model, at the time twice as expensive. Every child reserved about twice its
   real cost and drained the pool early.
2. **The estimate under-reserved.** Two days later: the up-front estimate read only the pipeline-wide
   `contentModel`, while the spawn path read the per-step overrides. With a premium override on the
   concept, the estimate priced every step as cheap.

## Investigation

Both bugs had one root: two code paths each answered "which model will this step run on?" on their own,
and nothing compared their answers. Fixing either call site would have left the next pipeline free to
diverge again. The invariant worth enforcing was not a number but a relation: for every combination of
mode and overrides, the estimate must be at least the sum of what the children will reserve.

## Fix

Three layers, all in the commit of 1 May 2026:

1. **One resolver.** `resolveModelForUseCase(useCase, ctx)` is the only mapping from a step to a model:
   per-step override, then pipeline model, then the use case's default tier. The estimate and the spawn
   path both call it.
2. **A property test.** The estimate is exported as a pure function and tested over every pipeline mode,
   chapter count and override permutation against `estimate ≥ Σ worst case of each child`, plus a
   bug-exact reproduction of the failing input.
3. **A logged safety net.** A new database function, `top_up_pipeline_reservation`, grows an in-flight
   pipeline's pool from the user's available balance when a child would otherwise be refused. The spawn
   retries once after a successful top-up. It takes the same locks in the same order as the normal
   reservation (balance row, then pipeline row), so it cannot deadlock against it. The user's total charge
   does not change, because each child's commit is capped at its own reservation; only the hold grows.
   Every top-up writes a warning, since every top-up means an estimate was wrong.

The token buffer moved twice that day: from 0.5 to 1.0 as part of the fix, then to 0.7, because 1.0
locked roughly twice the credits a typical run needs and the top-up now catches residual drift. The 0.7 is
a heuristic: the code comment calls it the 95th-percentile response length, but no measurement behind that
figure is in the repository.

## Guard that keeps it fixed

- The property test for the Whiteboard pipeline, and the same property for the pipelines added later:
  Adventure prep (one child per chapter plus one) and Adventure build, whose estimate must also cover the
  most expensive retry path.
- Nine database integration tests for the top-up function: a successful top-up and repeated top-ups,
  invalid amounts, an unknown or already finished pipeline, insufficient balance, and a caller who does
  not own the pipeline.
- Estimator tests for speech, images and video pin the formula each worker uses, so an estimator cannot
  change without the test pointing at the worker.
- The live pipeline test asserts that the children's reservations sum to no more than the pipeline's.
- The 402 response a route sends when credits are short is built by a helper that requires both
  `creditsRequired` and `creditsRemaining`; leaving one out does not compile.

## Lesson

When two paths must agree, have them call the same function, and test the agreement as a property
rather than one example. Keep a safety net for what the property misses, but make it loud: a fallback
that silently absorbs drift turns a bug into a cost nobody sees.
