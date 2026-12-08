-- Story 8 (R42 lj08) — Pipeline Child Spawn RPC
--
-- Adds `spawn_pipeline_child_llm_job` for atomic INSERT-of-child + transfer
-- of credits_reserved from the parent pipeline row to the new child sys_jobs_llm
-- row. This lets each child use the standard `commit_credits` /
-- `refund_credits` flow against `sys_jobs_llm` (per-row reservation), while
-- the pipeline-level pre-reservation continues to lock the user's quota
-- against concurrent operations.
--
-- Why a dedicated RPC?
--   * Atomic vs. two separate UPDATEs (race-safe even if pipeline
--     has multiple workers — defense-in-depth, today only one)
--   * Single error-path: if parent's credits_reserved < estimated, we reject
--     up-front instead of leaving an INSERTed child stranded
--   * Mirrors the lj01 RPC family (create_*_with_reservation) for symmetry

CREATE OR REPLACE FUNCTION public.spawn_pipeline_child_llm_job(
  p_user_id UUID,
  p_pipeline_id UUID,
  p_use_case VARCHAR,
  p_endpoint VARCHAR,
  p_module VARCHAR,
  p_action VARCHAR,
  p_prompt_input JSONB,
  p_prompt_hash TEXT,
  p_estimated_credits INT,
  p_book_id UUID DEFAULT NULL
)
RETURNS TABLE(
  success BOOLEAN,
  child_job_id UUID,
  parent_credits_remaining INT,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_parent_reserved INT;
  v_parent_user UUID;
  v_parent_status VARCHAR;
  v_child_id UUID;
BEGIN
  -- Lock + read parent
  SELECT credits_reserved, user_id, status
    INTO v_parent_reserved, v_parent_user, v_parent_status
  FROM public.sys_jobs_pipeline
  WHERE id = p_pipeline_id
  FOR UPDATE;

  IF v_parent_reserved IS NULL THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, 0, 'Pipeline not found'::TEXT;
    RETURN;
  END IF;

  IF v_parent_user <> p_user_id THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, v_parent_reserved, 'Pipeline owner mismatch'::TEXT;
    RETURN;
  END IF;

  IF v_parent_status IN ('completed', 'failed') THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, v_parent_reserved,
      ('Pipeline already terminal: ' || v_parent_status)::TEXT;
    RETURN;
  END IF;

  IF p_estimated_credits < 0 THEN
    p_estimated_credits := 0;
  END IF;

  IF v_parent_reserved < p_estimated_credits THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, v_parent_reserved,
      ('Parent reservation exhausted (have ' || v_parent_reserved
       || ', need ' || p_estimated_credits || ')')::TEXT;
    RETURN;
  END IF;

  -- Transfer reservation: parent -= estimated. bill_quota_balances.reserved_credits
  -- stays unchanged (the locked total is conserved across the transfer).
  UPDATE public.sys_jobs_pipeline
  SET credits_reserved = credits_reserved - p_estimated_credits,
      updated_at = NOW()
  WHERE id = p_pipeline_id;

  -- Insert child with its own reservation
  INSERT INTO public.sys_jobs_llm (
    user_id, book_id, pipeline_id,
    use_case, endpoint, module, action,
    prompt_input, prompt_hash,
    credits_reserved, status
  ) VALUES (
    p_user_id, p_book_id, p_pipeline_id,
    p_use_case, p_endpoint, p_module, p_action,
    p_prompt_input, p_prompt_hash,
    p_estimated_credits, 'pending'
  )
  RETURNING id INTO v_child_id;

  RETURN QUERY SELECT TRUE, v_child_id,
    (v_parent_reserved - p_estimated_credits), 'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.spawn_pipeline_child_llm_job(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, JSONB, TEXT, INT, UUID) IS
  'Atomic INSERT of a sys_jobs_llm child row + transfer of credits_reserved from parent sys_jobs_pipeline. Fails if parent does not own the row, is terminal, or has insufficient reservation. Used by PipelineJobOrchestrator.spawnLLMJob (Story 8 / lj08).';
