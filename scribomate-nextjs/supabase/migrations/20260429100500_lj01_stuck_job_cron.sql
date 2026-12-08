-- R42 / lj01 — Stuck-Job Cron-based recovery
--
-- Belt-and-suspenders mechanism for jobs that stay in 'running' state for
-- longer than 10 minutes. Pairs with the user-triggered Stale-Check at
-- /initiate-time (Story 2). The cron runs every 5 minutes; users see at
-- most a 5-minute window of falsely-running state.
--
-- All recovery logic is wrapped in public.recover_stuck_jobs() so the cron
-- definition stays small and the function can be invoked directly for tests.
-- See docs/stories/lj01_db-foundation.md.

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ----------------------------------------------------------------------------
-- recover_stuck_jobs
-- ----------------------------------------------------------------------------
-- Marks jobs older than threshold as 'failed', refunds reservations.
-- Runs in a single transaction per call. Both LLM and Pipeline tables.
-- Returns count of recovered rows so we can verify in tests.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recover_stuck_jobs(
  p_threshold INTERVAL DEFAULT '10 minutes'
)
RETURNS TABLE(
  recovered_llm INT,
  recovered_pipeline INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_llm_count INT := 0;
  v_pipeline_count INT := 0;
  v_row RECORD;
BEGIN
  -- Recover stuck LLM jobs
  FOR v_row IN
    SELECT id, user_id, credits_reserved
    FROM public.sys_jobs_llm
    WHERE status = 'running'
      AND started_at IS NOT NULL
      AND NOW() - started_at > p_threshold
    LIMIT 100
    FOR UPDATE SKIP LOCKED
  LOOP
    -- Refund reservation (if any) — uses refund_credits which handles both
    -- the active-period UPDATE and the job-row clear atomically.
    IF v_row.credits_reserved > 0 THEN
      PERFORM public.refund_credits(
        v_row.user_id,
        'sys_jobs_llm'::VARCHAR,
        v_row.id,
        'Stuck job auto-recovery (running > threshold)'::TEXT
      );
    END IF;

    -- Mark failed (refund_credits already wrote the error_message + cleared reservation)
    UPDATE public.sys_jobs_llm
    SET status = 'failed',
        completed_at = COALESCE(completed_at, NOW()),
        error_message = COALESCE(error_message, 'Stuck job auto-recovery (running > threshold)'),
        updated_at = NOW()
    WHERE id = v_row.id;

    v_llm_count := v_llm_count + 1;
  END LOOP;

  -- Recover stuck Pipeline jobs
  FOR v_row IN
    SELECT id, user_id, credits_reserved
    FROM public.sys_jobs_pipeline
    WHERE status = 'running'
      AND started_at IS NOT NULL
      AND NOW() - started_at > p_threshold
    LIMIT 100
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_row.credits_reserved > 0 THEN
      PERFORM public.refund_credits(
        v_row.user_id,
        'sys_jobs_pipeline'::VARCHAR,
        v_row.id,
        'Stuck pipeline auto-recovery (running > threshold)'::TEXT
      );
    END IF;

    UPDATE public.sys_jobs_pipeline
    SET status = 'failed',
        completed_at = COALESCE(completed_at, NOW()),
        error_message = COALESCE(error_message, 'Stuck pipeline auto-recovery (running > threshold)'),
        updated_at = NOW()
    WHERE id = v_row.id;

    v_pipeline_count := v_pipeline_count + 1;
  END LOOP;

  RETURN QUERY SELECT v_llm_count, v_pipeline_count;
END;
$$;

COMMENT ON FUNCTION public.recover_stuck_jobs(INTERVAL) IS
  'Cron-callable recovery for jobs stuck in running state past the threshold. Refunds reservations and marks rows failed.';

-- Schedule the cron (every 5 minutes). Use a NAMED job so we can replace it
-- idempotently across migration re-runs.
DO $$
BEGIN
  -- Unschedule any previous incarnation (safe if it does not exist)
  PERFORM cron.unschedule('lj01_recover_stuck_jobs');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

SELECT cron.schedule(
  'lj01_recover_stuck_jobs',
  '*/5 * * * *',
  $$SELECT public.recover_stuck_jobs('10 minutes'::INTERVAL);$$
);
