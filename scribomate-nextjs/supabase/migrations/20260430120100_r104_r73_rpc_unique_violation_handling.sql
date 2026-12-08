-- R104 + R73 — RPC updates: ON CONFLICT handling via unique_violation
--
-- Companion to the partial unique indexes added in
-- 20260430120000_r104_r73_idempotency_unique_indexes.sql.
--
-- Both create_*_with_reservation RPCs now:
--   1. Try the INSERT
--   2. On `unique_violation`: SELECT the existing active row (race-safely
--      created by another tx between our request and INSERT), return its
--      id with `already_existed=TRUE` and skip the credit reservation
--      (the existing row already has its own reservation).
--   3. On normal INSERT: reserve credits as before.
--
-- New return column `already_existed BOOLEAN` so the frontend can surface
-- the "already running" state via `alreadyRunning: true` in the response.
-- Backwards-compatible: existing callers that ignore the new column see
-- the same shape; the underlying ID is correct in both branches.

-- ----------------------------------------------------------------------------
-- create_pipeline_with_reservation (R104: + p_input_hash + already_existed)
--
-- DROP first because both signature (new TEXT param) and return shape
-- (new BOOLEAN column) change — CREATE OR REPLACE alone can't change
-- return types.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_pipeline_with_reservation(UUID, UUID, VARCHAR, JSONB, INT);
DROP FUNCTION IF EXISTS public.create_pipeline_with_reservation(UUID, UUID, VARCHAR, JSONB, INT, TEXT);

CREATE OR REPLACE FUNCTION public.create_pipeline_with_reservation(
  p_user_id UUID,
  p_book_id UUID,
  p_kind VARCHAR,
  p_input_config JSONB,
  p_estimated_credits INT,
  p_input_hash TEXT DEFAULT NULL
)
RETURNS TABLE(
  success BOOLEAN,
  pipeline_id UUID,
  credits_remaining INT,
  message TEXT,
  already_existed BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_pipeline_id UUID;
  v_existing_id UUID;
  v_reserve RECORD;
BEGIN
  -- Try INSERT — partial unique index catches duplicates atomically
  BEGIN
    INSERT INTO public.sys_jobs_pipeline (
      user_id, book_id, kind, input_config, input_hash, status
    )
    VALUES (
      p_user_id, p_book_id, p_kind,
      COALESCE(p_input_config, '{}'::jsonb),
      p_input_hash, 'pending'
    )
    RETURNING id INTO v_pipeline_id;
  EXCEPTION
    WHEN unique_violation THEN
      -- Idempotency: another active pipeline with same
      -- (user, kind, input_hash) was inserted by a concurrent request.
      -- Look it up and return its id — no second reservation, no orphan.
      SELECT id INTO v_existing_id
      FROM public.sys_jobs_pipeline
      WHERE user_id = p_user_id
        AND kind = p_kind
        AND input_hash = p_input_hash
        AND status IN ('pending', 'running')
      ORDER BY created_at DESC
      LIMIT 1;

      RETURN QUERY SELECT
        TRUE,
        v_existing_id,
        0,  -- credits_remaining: caller already has the reservation
        'Idempotency hit — existing pipeline returned'::TEXT,
        TRUE;
      RETURN;
  END;

  -- Reserve credits (atomic in same transaction)
  SELECT * INTO v_reserve
  FROM public.reserve_credits(
    p_user_id, p_estimated_credits,
    'sys_jobs_pipeline', v_pipeline_id
  );

  IF NOT v_reserve.success THEN
    -- Rollback: delete the pipeline row to avoid orphan rows
    DELETE FROM public.sys_jobs_pipeline WHERE id = v_pipeline_id;
    RETURN QUERY SELECT
      FALSE, NULL::UUID,
      v_reserve.credits_remaining,
      v_reserve.message,
      FALSE;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    TRUE, v_pipeline_id,
    v_reserve.credits_remaining,
    'OK'::TEXT,
    FALSE;
END;
$$;

COMMENT ON FUNCTION public.create_pipeline_with_reservation(UUID, UUID, VARCHAR, JSONB, INT, TEXT) IS
  'Atomically creates a pipeline row + reserves credits. Race-safe via partial unique index `idx_sys_jobs_pipeline_idempotency`: concurrent calls with same (user, kind, input_hash) deduplicate to a single row. Returns already_existed=TRUE on idempotency hit. R104.';

-- ----------------------------------------------------------------------------
-- create_llm_job_with_reservation (R73: + already_existed + ON CONFLICT)
--
-- DROP first to allow return-shape change (new BOOLEAN column).
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_llm_job_with_reservation(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, JSONB, TEXT, INT, UUID);

CREATE OR REPLACE FUNCTION public.create_llm_job_with_reservation(
  p_user_id UUID,
  p_book_id UUID,
  p_use_case VARCHAR,
  p_endpoint VARCHAR,
  p_module VARCHAR,
  p_action VARCHAR,
  p_prompt_input JSONB,
  p_prompt_hash TEXT,
  p_estimated_credits INT,
  p_pipeline_id UUID DEFAULT NULL
)
RETURNS TABLE(
  success BOOLEAN,
  job_id UUID,
  credits_remaining INT,
  message TEXT,
  already_existed BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_job_id UUID;
  v_existing_id UUID;
  v_reserve RECORD;
BEGIN
  -- Try INSERT — partial unique index catches duplicates atomically
  BEGIN
    INSERT INTO public.sys_jobs_llm (
      user_id, book_id, pipeline_id, use_case, endpoint,
      module, action, prompt_input, prompt_hash, status
    )
    VALUES (
      p_user_id, p_book_id, p_pipeline_id, p_use_case, p_endpoint,
      p_module, p_action, p_prompt_input, p_prompt_hash, 'pending'
    )
    RETURNING id INTO v_job_id;
  EXCEPTION
    WHEN unique_violation THEN
      -- Idempotency: another active LLM job with same
      -- (user, use_case, prompt_hash) was inserted by a concurrent
      -- request. Look it up and return its id.
      SELECT id INTO v_existing_id
      FROM public.sys_jobs_llm
      WHERE user_id = p_user_id
        AND use_case = p_use_case
        AND prompt_hash = p_prompt_hash
        AND status IN ('pending', 'running')
      ORDER BY created_at DESC
      LIMIT 1;

      RETURN QUERY SELECT
        TRUE,
        v_existing_id,
        0,
        'Idempotency hit — existing job returned'::TEXT,
        TRUE;
      RETURN;
  END;

  -- Reserve credits (atomic in same transaction)
  SELECT * INTO v_reserve
  FROM public.reserve_credits(
    p_user_id, p_estimated_credits,
    'sys_jobs_llm', v_job_id
  );

  IF NOT v_reserve.success THEN
    DELETE FROM public.sys_jobs_llm WHERE id = v_job_id;
    RETURN QUERY SELECT
      FALSE, NULL::UUID,
      v_reserve.credits_remaining,
      v_reserve.message,
      FALSE;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    TRUE, v_job_id,
    v_reserve.credits_remaining,
    'OK'::TEXT,
    FALSE;
END;
$$;

COMMENT ON FUNCTION public.create_llm_job_with_reservation(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, JSONB, TEXT, INT, UUID) IS
  'Atomically creates an LLM job row + reserves credits. Race-safe via partial unique index `idx_sys_jobs_llm_idempotency`: concurrent calls with same (user, use_case, prompt_hash) deduplicate to a single row. Returns already_existed=TRUE on idempotency hit. R73 + R104.';
