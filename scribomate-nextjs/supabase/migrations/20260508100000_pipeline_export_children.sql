-- TTI Pipeline-Children — extend sys_jobs_export to be spawnable as a
-- child of a sys_jobs_pipeline row, mirroring the lj08 LLM pattern but
-- without per-child reservation transfer.
--
-- Why no credits_reserved column on sys_jobs_export?
--   Adding it would require migrating every existing export code-path
--   (frontend-triggered character/section/audio/PDF/etc. jobs) to use
--   commit_credits/refund_credits against sys_jobs_export rows instead
--   of `log_usage_and_deduct_credits` against bill_quota_balances.credits
--   directly. Out of scope for v1.
--
-- How does this avoid double-billing then?
--   The two columns on bill_quota_balances are independent:
--     * `reserved_credits` — touched by reserve_credits/refund_credits
--       (pipeline-pool accounting)
--     * `credits` — touched by log_usage_and_deduct_credits
--       (actual user-balance debit)
--   The parent pipeline reserves the worst-case TTI cost into the *reserved*
--   bucket via create_pipeline_with_reservation. spawn_pipeline_child_export_job
--   decrements the parent's `credits_reserved` field on sys_jobs_pipeline
--   (pool accounting), then INSERTs the export row. The worker runs and calls
--   log_usage_and_deduct_credits which debits `credits` — independent column.
--   At pipeline finalisation, runPipeline calls refund_credits which returns
--   any unused `reserved_credits` to the user's available balance. Net cost
--   to the user equals exactly the sum of worker-side deductions (= actual
--   TTI cost) plus zero (because the reservation gets refunded). No double
--   billing.
--
-- Structurally consistent with spawn_pipeline_child_llm_job, just simpler on
-- the child side (no per-row reservation column to maintain).

ALTER TABLE public.sys_jobs_export
  ADD COLUMN IF NOT EXISTS pipeline_id UUID
    REFERENCES public.sys_jobs_pipeline(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sys_jobs_export_pipeline_id
  ON public.sys_jobs_export(pipeline_id)
  WHERE pipeline_id IS NOT NULL;

COMMENT ON COLUMN public.sys_jobs_export.pipeline_id IS
  'Optional FK to sys_jobs_pipeline. When set, the export job was spawned by a pipeline. The pipeline owns the worst-case TTI reservation in bill_quota_balances.reserved_credits via its own credits_reserved pool; the export worker still deducts the actual cost from bill_quota_balances.credits as usual (different column, no double-billing). The pipeline pool gets refunded at finalisation for any drift between worst-case reservation and actual deductions.';

-- ============================================================================
-- RPC: spawn_pipeline_child_export_job
-- ============================================================================

CREATE OR REPLACE FUNCTION public.spawn_pipeline_child_export_job(
  p_user_id UUID,
  p_pipeline_id UUID,
  p_export_type VARCHAR,
  p_metadata JSONB,
  p_estimated_credits INT,
  p_book_id UUID DEFAULT NULL,
  p_section_id UUID DEFAULT NULL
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

  -- Transfer reservation from parent (export child has no own reservation column;
  -- credits stay locked at the bill_quota_balances level via the parent pipeline's
  -- pre-reservation, which gets refunded by runPipeline's finalisation).
  UPDATE public.sys_jobs_pipeline
  SET credits_reserved = credits_reserved - p_estimated_credits,
      updated_at = NOW()
  WHERE id = p_pipeline_id;

  -- Insert child export row.
  INSERT INTO public.sys_jobs_export (
    user_id, book_id, section_id, pipeline_id,
    export_type, metadata, status
  ) VALUES (
    p_user_id, p_book_id, p_section_id, p_pipeline_id,
    p_export_type, p_metadata, 'PENDING'
  )
  RETURNING id INTO v_child_id;

  RETURN QUERY SELECT TRUE, v_child_id,
    (v_parent_reserved - p_estimated_credits), 'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.spawn_pipeline_child_export_job(UUID, UUID, VARCHAR, JSONB, INT, UUID, UUID) IS
  'Atomic INSERT of a sys_jobs_export child row + decrement of parent sys_jobs_pipeline.credits_reserved. Fails if parent is missing, owned by a different user, terminal, or has insufficient reservation. Mirrors spawn_pipeline_child_llm_job (lj08) but for TTI export jobs.';
