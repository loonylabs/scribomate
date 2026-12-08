-- top_up_pipeline_reservation — Defense-in-depth for parent reservation drift
--
-- Atomically increases an in-flight pipeline's `credits_reserved` by drawing
-- additional `available_credits` (= `credits` - `reserved_credits`) from the
-- user's active quota period.
--
-- Used by `PipelineJobOrchestrator.spawnChild` as a fallback when a child
-- spawn would fail with "Parent reservation exhausted". The pre-flight
-- `estimateCredits` already targets the worst-case sum of all child spawns,
-- but if estimate-vs-actual ever drifts again (new model, override mismatch,
-- pricing-cache stale), this RPC keeps the pipeline running by topping up
-- the gap from the user's available balance instead of crashing mid-pipeline
-- and leaving partial state behind.
--
-- Cost contract: total user spend is unchanged — `commit_credits` still caps
-- per-child commits at the child's own reservation. Top-up only allows the
-- worst-case hold to grow; refunds at completion clear it back to credits.
--
-- Lock order (matches `reserve_credits` to avoid deadlocks):
--   1. bill_quota_balances active period (FOR UPDATE)
--   2. sys_jobs_pipeline target row (FOR UPDATE)
--
-- Returns success=false if:
--   - amount <= 0
--   - pipeline not found OR owner mismatch OR terminal (completed/failed)
--   - no active quota period
--   - tier='unregistered' (matches reserve_credits gate)
--   - insufficient available credits (credits - reserved < amount)

CREATE OR REPLACE FUNCTION public.top_up_pipeline_reservation(
  p_user_id UUID,
  p_pipeline_id UUID,
  p_amount INT
)
RETURNS TABLE(
  success BOOLEAN,
  parent_credits_reserved INT,
  user_credits_remaining INT,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_credits INT;
  v_reserved INT;
  v_available INT;
  v_tier TEXT;
  v_balance_id UUID;
  v_parent_user UUID;
  v_parent_status VARCHAR;
  v_parent_reserved INT;
BEGIN
  -- Validate amount
  IF p_amount <= 0 THEN
    RETURN QUERY SELECT FALSE, 0, 0, 'Amount must be positive'::TEXT;
    RETURN;
  END IF;

  -- Lock active quota period (same as reserve_credits — preserves lock order)
  SELECT b.id, b.credits, b.reserved_credits, b.tier
    INTO v_balance_id, v_credits, v_reserved, v_tier
  FROM public.bill_quota_balances b
  WHERE b.user_id = p_user_id
    AND b.period_start_date <= CURRENT_DATE
    AND b.period_end_date > CURRENT_DATE
  ORDER BY b.period_start_date DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 0, 0, 'No active quota period for user'::TEXT;
    RETURN;
  END IF;

  IF v_tier = 'unregistered' THEN
    RETURN QUERY SELECT FALSE, 0, 0, 'Unregistered users cannot use AI features'::TEXT;
    RETURN;
  END IF;

  -- Lock pipeline row, validate ownership + non-terminal status
  SELECT credits_reserved, user_id, status
    INTO v_parent_reserved, v_parent_user, v_parent_status
  FROM public.sys_jobs_pipeline
  WHERE id = p_pipeline_id
  FOR UPDATE;

  IF v_parent_reserved IS NULL THEN
    RETURN QUERY SELECT FALSE, 0, GREATEST(v_credits - v_reserved, 0),
      'Pipeline not found'::TEXT;
    RETURN;
  END IF;

  IF v_parent_user <> p_user_id THEN
    RETURN QUERY SELECT FALSE, v_parent_reserved, GREATEST(v_credits - v_reserved, 0),
      'Pipeline owner mismatch'::TEXT;
    RETURN;
  END IF;

  IF v_parent_status IN ('completed', 'failed') THEN
    RETURN QUERY SELECT FALSE, v_parent_reserved, GREATEST(v_credits - v_reserved, 0),
      ('Pipeline already terminal: ' || v_parent_status)::TEXT;
    RETURN;
  END IF;

  v_available := v_credits - v_reserved;

  IF v_available < p_amount THEN
    RETURN QUERY SELECT FALSE, v_parent_reserved, GREATEST(v_available, 0),
      'Insufficient credits to top up reservation'::TEXT;
    RETURN;
  END IF;

  -- Atomic top-up: move v_amount from available → reserved on the user balance
  -- AND grow the parent pipeline's reservation by the same amount.
  UPDATE public.bill_quota_balances
  SET reserved_credits = reserved_credits + p_amount,
      updated_at = NOW()
  WHERE id = v_balance_id;

  UPDATE public.sys_jobs_pipeline
  SET credits_reserved = credits_reserved + p_amount,
      updated_at = NOW()
  WHERE id = p_pipeline_id;

  RETURN QUERY SELECT
    TRUE,
    v_parent_reserved + p_amount,
    v_available - p_amount,
    'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.top_up_pipeline_reservation(UUID, UUID, INT) IS
  'Defense-in-depth: atomically grow an in-flight pipeline''s credits_reserved by drawing additional available_credits from the user''s active quota period. Used by spawnChild when estimate-vs-actual drift would otherwise crash the pipeline. Same lock order as reserve_credits.';
