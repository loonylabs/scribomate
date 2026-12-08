-- R42 / lj01 — Atomic create-with-reservation RPCs
--
-- Race-Condition-frei: INSERT + Reserve in einer Transaktion. Wenn Reserve
-- failed: kein orphan Job-Row. Verhindert dass User mit hoher Frequenz
-- Job-Rows ohne zugehörige Reservierung anhäufen kann (Bot-Vector).
-- See docs/stories/lj01_db-foundation.md (Architecture Decision #11).

-- ----------------------------------------------------------------------------
-- create_pipeline_with_reservation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_pipeline_with_reservation(
  p_user_id UUID,
  p_book_id UUID,
  p_kind VARCHAR,
  p_input_config JSONB,
  p_estimated_credits INT
)
RETURNS TABLE(
  success BOOLEAN,
  pipeline_id UUID,
  credits_remaining INT,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_pipeline_id UUID;
  v_reserve RECORD;
BEGIN
  -- Insert pipeline row
  INSERT INTO public.sys_jobs_pipeline (user_id, book_id, kind, input_config, status)
  VALUES (p_user_id, p_book_id, p_kind, COALESCE(p_input_config, '{}'::jsonb), 'pending')
  RETURNING id INTO v_pipeline_id;

  -- Reserve credits (atomic in same transaction)
  SELECT * INTO v_reserve
  FROM public.reserve_credits(p_user_id, p_estimated_credits, 'sys_jobs_pipeline', v_pipeline_id);

  IF NOT v_reserve.success THEN
    -- Rollback: delete the pipeline row to avoid orphan rows
    DELETE FROM public.sys_jobs_pipeline WHERE id = v_pipeline_id;
    RETURN QUERY SELECT FALSE, NULL::UUID, v_reserve.credits_remaining, v_reserve.message;
    RETURN;
  END IF;

  RETURN QUERY SELECT TRUE, v_pipeline_id, v_reserve.credits_remaining, 'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.create_pipeline_with_reservation(UUID, UUID, VARCHAR, JSONB, INT) IS
  'Atomically creates a pipeline row and reserves credits in one transaction. Race-safe — no orphan rows on reservation failure.';

-- ----------------------------------------------------------------------------
-- create_llm_job_with_reservation
-- ----------------------------------------------------------------------------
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
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_job_id UUID;
  v_reserve RECORD;
BEGIN
  -- Insert LLM job row
  INSERT INTO public.sys_jobs_llm (
    user_id, book_id, pipeline_id, use_case, endpoint,
    module, action, prompt_input, prompt_hash, status
  )
  VALUES (
    p_user_id, p_book_id, p_pipeline_id, p_use_case, p_endpoint,
    p_module, p_action, p_prompt_input, p_prompt_hash, 'pending'
  )
  RETURNING id INTO v_job_id;

  -- Reserve credits (atomic in same transaction)
  SELECT * INTO v_reserve
  FROM public.reserve_credits(p_user_id, p_estimated_credits, 'sys_jobs_llm', v_job_id);

  IF NOT v_reserve.success THEN
    -- Rollback: delete the job row to avoid orphan rows
    DELETE FROM public.sys_jobs_llm WHERE id = v_job_id;
    RETURN QUERY SELECT FALSE, NULL::UUID, v_reserve.credits_remaining, v_reserve.message;
    RETURN;
  END IF;

  RETURN QUERY SELECT TRUE, v_job_id, v_reserve.credits_remaining, 'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.create_llm_job_with_reservation(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, JSONB, TEXT, INT, UUID) IS
  'Atomically creates an LLM job row and reserves credits in one transaction. Race-safe — no orphan rows on reservation failure.';
