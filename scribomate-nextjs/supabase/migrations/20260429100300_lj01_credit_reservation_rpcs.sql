-- R42 / lj01 — Credit reservation RPCs (reserve / commit / refund)
--
-- Atomic credit reservation system for in-flight LLM jobs and pipelines.
-- Closes the credit-fairness gap: credits are reserved BEFORE the provider
-- call, so a connection-kill mid-LLM no longer results in free LLM calls.
-- See docs/stories/lj01_db-foundation.md.

-- ----------------------------------------------------------------------------
-- reserve_credits
-- ----------------------------------------------------------------------------
-- Atomically reserves p_amount credits for a given job (sys_jobs_llm or
-- sys_jobs_pipeline). Locks the active-period row in bill_quota_balances
-- (FOR UPDATE) to prevent races with parallel reservations.
--
-- Returns success=false if:
--   - amount <= 0
--   - no active quota period for user
--   - tier is 'unregistered' (Tier-Block per Architecture Decision #15)
--   - insufficient credits (credits - reserved_credits < amount)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_credits(
  p_user_id UUID,
  p_amount INT,
  p_ref_table VARCHAR,
  p_ref_id UUID
)
RETURNS TABLE(
  success BOOLEAN,
  credits_remaining INT,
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
BEGIN
  -- Validate amount
  IF p_amount <= 0 THEN
    RETURN QUERY SELECT FALSE, 0, 'Amount must be positive'::TEXT;
    RETURN;
  END IF;

  -- Validate ref_table early (before locking)
  IF p_ref_table NOT IN ('sys_jobs_llm', 'sys_jobs_pipeline') THEN
    RAISE EXCEPTION 'Invalid ref_table: %', p_ref_table;
  END IF;

  -- Lock the active period row to prevent races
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
    RETURN QUERY SELECT FALSE, 0, 'No active quota period for user'::TEXT;
    RETURN;
  END IF;

  -- Tier-Block: unregistered users cannot use AI features
  IF v_tier = 'unregistered' THEN
    RETURN QUERY SELECT FALSE, 0, 'Unregistered users cannot use AI features'::TEXT;
    RETURN;
  END IF;

  v_available := v_credits - v_reserved;

  IF v_available < p_amount THEN
    RETURN QUERY SELECT FALSE, GREATEST(v_available, 0), 'Insufficient credits'::TEXT;
    RETURN;
  END IF;

  -- Atomic reserve
  UPDATE public.bill_quota_balances
  SET reserved_credits = reserved_credits + p_amount,
      updated_at = NOW()
  WHERE id = v_balance_id;

  -- Mirror reserved amount onto the job row (Service-Role bypasses RLS)
  IF p_ref_table = 'sys_jobs_llm' THEN
    UPDATE public.sys_jobs_llm
    SET credits_reserved = p_amount, updated_at = NOW()
    WHERE id = p_ref_id;
  ELSIF p_ref_table = 'sys_jobs_pipeline' THEN
    UPDATE public.sys_jobs_pipeline
    SET credits_reserved = p_amount, updated_at = NOW()
    WHERE id = p_ref_id;
  END IF;

  RETURN QUERY SELECT TRUE, v_available - p_amount, 'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.reserve_credits(UUID, INT, VARCHAR, UUID) IS
  'Atomically reserve credits for an in-flight job. Race-safe via FOR UPDATE on active-period row. Blocks unregistered tier.';

-- ----------------------------------------------------------------------------
-- commit_credits
-- ----------------------------------------------------------------------------
-- Releases the existing reservation and deducts the actual amount via the
-- existing log_usage_and_deduct_credits RPC (which atomically updates
-- bill_quota_balances.credits + inserts bill_usage_logs row + bill_credit_ledger).
--
-- Caps committed at reserved (cannot commit more than reserved) — extra
-- coverage gap is absorbed by the platform, not the user.
--
-- Refunds the difference between reserved and actual back to the active
-- period as part of the same transaction.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.commit_credits(
  p_user_id UUID,
  p_ref_table VARCHAR,
  p_ref_id UUID,
  p_actual_cost_dollars NUMERIC,
  p_provider VARCHAR,
  p_model VARCHAR,
  p_endpoint VARCHAR,
  p_module VARCHAR DEFAULT NULL,
  p_action VARCHAR DEFAULT NULL,
  p_book_id UUID DEFAULT NULL,
  p_input_tokens INT DEFAULT 0,
  p_output_tokens INT DEFAULT 0,
  p_reasoning_tokens INT DEFAULT NULL,
  p_cache_read_tokens INT DEFAULT NULL
)
RETURNS TABLE(
  success BOOLEAN,
  credits_committed INT,
  credits_refunded INT,
  credits_remaining INT,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reserved INT;
  v_credits_to_commit INT;
  v_refund INT;
  v_balance_id UUID;
  v_log_result RECORD;
  v_remaining INT;
BEGIN
  -- Validate ref_table early
  IF p_ref_table NOT IN ('sys_jobs_llm', 'sys_jobs_pipeline') THEN
    RAISE EXCEPTION 'Invalid ref_table: %', p_ref_table;
  END IF;

  -- Calculate actual credits to commit (100,000 credits = $1.00)
  v_credits_to_commit := CEIL(p_actual_cost_dollars * 100000)::INT;
  IF v_credits_to_commit < 0 THEN
    v_credits_to_commit := 0;
  END IF;

  -- Read current reservation from job row (with lock)
  IF p_ref_table = 'sys_jobs_llm' THEN
    SELECT credits_reserved INTO v_reserved
    FROM public.sys_jobs_llm WHERE id = p_ref_id FOR UPDATE;
  ELSIF p_ref_table = 'sys_jobs_pipeline' THEN
    SELECT credits_reserved INTO v_reserved
    FROM public.sys_jobs_pipeline WHERE id = p_ref_id FOR UPDATE;
  END IF;

  IF v_reserved IS NULL THEN
    RETURN QUERY SELECT FALSE, 0, 0, 0, 'Job not found'::TEXT;
    RETURN;
  END IF;

  -- Cap committed at reserved (prevents overcharge if estimate was too low)
  IF v_credits_to_commit > v_reserved THEN
    v_credits_to_commit := v_reserved;
  END IF;

  v_refund := v_reserved - v_credits_to_commit;

  -- Step 1: Release the entire reservation in active-period row.
  -- The actual deduction is performed by log_usage_and_deduct_credits below.
  UPDATE public.bill_quota_balances
  SET reserved_credits = reserved_credits - v_reserved,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND period_start_date <= CURRENT_DATE
    AND period_end_date > CURRENT_DATE
  RETURNING id INTO v_balance_id;

  IF v_balance_id IS NULL THEN
    RAISE EXCEPTION 'Active quota period not found during commit for user %', p_user_id;
  END IF;

  -- Step 2: Use existing log_usage_and_deduct_credits for the actual deduction.
  -- This is atomic: bill_quota_balances.credits -= X + insert bill_usage_logs + insert bill_credit_ledger.
  -- Pass all 14 parameters explicitly (incl. actor) so the call resolves to
  -- the widest overload — there are 5 overloads and the 13-arg call is
  -- ambiguous against the 14-arg one with default actor.
  IF v_credits_to_commit > 0 THEN
    SELECT * INTO v_log_result
    FROM public.log_usage_and_deduct_credits(
      p_user_id,
      p_book_id,
      'llm_call'::VARCHAR,
      p_model,
      COALESCE(p_input_tokens, 0),
      COALESCE(p_output_tokens, 0),
      p_actual_cost_dollars,
      p_provider,
      p_endpoint,
      p_reasoning_tokens,
      p_cache_read_tokens,
      p_module,
      p_action,
      'user'::VARCHAR
    );

    IF NOT v_log_result.success THEN
      -- Should not happen since we already reserved — but if it does, restore reservation
      -- (defensive: keep user's account consistent).
      UPDATE public.bill_quota_balances
      SET reserved_credits = reserved_credits + v_reserved
      WHERE id = v_balance_id;
      RETURN QUERY SELECT FALSE, 0, 0, COALESCE(v_log_result.credits_remaining, 0), v_log_result.error_message::TEXT;
      RETURN;
    END IF;
    v_remaining := v_log_result.credits_remaining;
  ELSE
    -- Nothing to commit (zero actual cost) — read remaining from balance row
    SELECT GREATEST(credits - reserved_credits, 0) INTO v_remaining
    FROM public.bill_quota_balances WHERE id = v_balance_id;
  END IF;

  -- Step 3: Update the job row with actual amount and clear reservation
  IF p_ref_table = 'sys_jobs_llm' THEN
    UPDATE public.sys_jobs_llm
    SET credits_actual = v_credits_to_commit, credits_reserved = 0, updated_at = NOW()
    WHERE id = p_ref_id;
  ELSIF p_ref_table = 'sys_jobs_pipeline' THEN
    UPDATE public.sys_jobs_pipeline
    SET credits_actual = v_credits_to_commit, credits_reserved = 0, updated_at = NOW()
    WHERE id = p_ref_id;
  END IF;

  RETURN QUERY SELECT
    TRUE,
    v_credits_to_commit,
    v_refund,
    GREATEST(COALESCE(v_remaining, 0), 0),
    'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.commit_credits(UUID, VARCHAR, UUID, NUMERIC, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, UUID, INT, INT, INT, INT) IS
  'Commit actual usage and refund the difference. Wraps log_usage_and_deduct_credits to keep reservation logic centralized.';

-- ----------------------------------------------------------------------------
-- refund_credits
-- ----------------------------------------------------------------------------
-- Returns the entire reservation to the user (used on job failure).
-- Idempotent: if reservation is already 0, returns success with 0 refunded.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_credits(
  p_user_id UUID,
  p_ref_table VARCHAR,
  p_ref_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS TABLE(
  success BOOLEAN,
  credits_refunded INT,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reserved INT;
BEGIN
  -- Validate ref_table early
  IF p_ref_table NOT IN ('sys_jobs_llm', 'sys_jobs_pipeline') THEN
    RAISE EXCEPTION 'Invalid ref_table: %', p_ref_table;
  END IF;

  IF p_ref_table = 'sys_jobs_llm' THEN
    SELECT credits_reserved INTO v_reserved
    FROM public.sys_jobs_llm WHERE id = p_ref_id FOR UPDATE;
  ELSIF p_ref_table = 'sys_jobs_pipeline' THEN
    SELECT credits_reserved INTO v_reserved
    FROM public.sys_jobs_pipeline WHERE id = p_ref_id FOR UPDATE;
  END IF;

  IF v_reserved IS NULL THEN
    RETURN QUERY SELECT FALSE, 0, 'Job not found'::TEXT;
    RETURN;
  END IF;

  IF v_reserved = 0 THEN
    RETURN QUERY SELECT TRUE, 0, 'Nothing to refund'::TEXT;
    RETURN;
  END IF;

  -- Release reservation in active period
  UPDATE public.bill_quota_balances
  SET reserved_credits = GREATEST(reserved_credits - v_reserved, 0),
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND period_start_date <= CURRENT_DATE
    AND period_end_date > CURRENT_DATE;

  IF p_ref_table = 'sys_jobs_llm' THEN
    UPDATE public.sys_jobs_llm
    SET credits_reserved = 0, error_message = COALESCE(p_reason, error_message), updated_at = NOW()
    WHERE id = p_ref_id;
  ELSIF p_ref_table = 'sys_jobs_pipeline' THEN
    UPDATE public.sys_jobs_pipeline
    SET credits_reserved = 0, error_message = COALESCE(p_reason, error_message), updated_at = NOW()
    WHERE id = p_ref_id;
  END IF;

  RETURN QUERY SELECT TRUE, v_reserved, 'OK'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.refund_credits(UUID, VARCHAR, UUID, TEXT) IS
  'Refund the full reservation back to the user. Idempotent — returns success with 0 refunded if reservation is already 0.';
