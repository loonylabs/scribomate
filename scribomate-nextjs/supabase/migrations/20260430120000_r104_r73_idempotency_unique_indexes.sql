-- R104 + R73 — Race-safe Idempotency for sys_jobs_llm + sys_jobs_pipeline
--
-- Replaces the SELECT-then-INSERT pattern with a DB-level Partial Unique
-- Index. Two concurrent requests with the same (user, kind/use_case,
-- input_hash/prompt_hash) → only one INSERT succeeds, the other gets a
-- `unique_violation` and the RPC returns the existing row.
--
-- Closes:
--   • R104 — Pipeline-Idempotency (`/initiate` double-click protection)
--   • R73  — Race-safe Idempotency for `sys_jobs_llm` (was the open
--            follow-up to lj02's SELECT-only check)
--
-- The companion RPC update (next migration) handles the `unique_violation`
-- exception and returns the existing job's id with `already_existed=TRUE`.

-- ----------------------------------------------------------------------------
-- 1. sys_jobs_pipeline: add input_hash column
-- ----------------------------------------------------------------------------
ALTER TABLE public.sys_jobs_pipeline
  ADD COLUMN IF NOT EXISTS input_hash TEXT;

COMMENT ON COLUMN public.sys_jobs_pipeline.input_hash IS
  'R104: SHA-256 of the canonicalized input_config. Used by the partial unique index `idx_sys_jobs_pipeline_idempotency` to deduplicate active pipelines per (user, kind, hash). Application sets via hashJSON() in idempotency.ts.';

-- ----------------------------------------------------------------------------
-- 2. Pre-migration cleanup: defang any currently-active duplicates
--
--    The existing non-unique index on sys_jobs_llm allowed duplicates. If
--    the production DB has any active rows that would violate the new
--    unique constraint, we'd fail to create the index. Strategy: nullify
--    `prompt_hash` on the older copies so they drop out of the partial
--    index's WHERE clause. The stuck-job-cron will eventually mark them
--    failed; their idempotency contribution is intentionally weakened.
--
--    sys_jobs_pipeline has no input_hash yet (we just added it), so there
--    are no duplicates to clean there.
-- ----------------------------------------------------------------------------
WITH active_duplicates AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY user_id, use_case, prompt_hash
    ORDER BY created_at DESC
  ) AS rn
  FROM public.sys_jobs_llm
  WHERE status IN ('pending', 'running') AND prompt_hash IS NOT NULL
)
UPDATE public.sys_jobs_llm
SET prompt_hash = NULL
WHERE id IN (SELECT id FROM active_duplicates WHERE rn > 1);

-- ----------------------------------------------------------------------------
-- 3. Replace non-unique idx_sys_jobs_llm_idempotency with unique partial
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_sys_jobs_llm_idempotency;

CREATE UNIQUE INDEX idx_sys_jobs_llm_idempotency
  ON public.sys_jobs_llm (user_id, use_case, prompt_hash)
  WHERE status IN ('pending', 'running') AND prompt_hash IS NOT NULL;

COMMENT ON INDEX public.idx_sys_jobs_llm_idempotency IS
  'R73 + R104: Partial unique index. Race-safely guarantees at most one active (pending/running) LLM job per (user, use_case, prompt_hash). RPC create_llm_job_with_reservation handles unique_violation by returning the existing job_id.';

-- ----------------------------------------------------------------------------
-- 4. Create unique partial index for sys_jobs_pipeline
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX idx_sys_jobs_pipeline_idempotency
  ON public.sys_jobs_pipeline (user_id, kind, input_hash)
  WHERE status IN ('pending', 'running') AND input_hash IS NOT NULL;

COMMENT ON INDEX public.idx_sys_jobs_pipeline_idempotency IS
  'R104: Partial unique index. Race-safely guarantees at most one active (pending/running) pipeline per (user, kind, input_hash). RPC create_pipeline_with_reservation handles unique_violation by returning the existing pipeline_id.';
