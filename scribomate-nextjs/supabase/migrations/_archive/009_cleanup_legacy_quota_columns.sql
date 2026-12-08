-- ============================================================================
-- Migration: 009_cleanup_legacy_quota_columns.sql
-- Purpose: Remove deprecated legacy columns related to the old quota system.
-- Date: 2025-11-20
--
-- BACKUP STRATEGY:
-- A database backup should be taken before applying this migration.
-- The rollback script is provided at the end of this file for emergency recovery.
--
-- CHANGES:
-- 1. Modify `get_current_quota` function to remove legacy fields from its output.
-- 2. Modify `log_usage_and_deduct_credits` function to stop inserting into legacy columns.
-- 3. Drop legacy columns from `user_quotas` table.
-- 4. Drop legacy columns from `usage_logs` table.
-- 5. Drop unused legacy functions `increment_llm_spent` and `increment_tts_calls`.
-- ============================================================================

-- ============================================================================
-- STEP 1: Update `get_current_quota` function
-- ============================================================================
-- Purpose: Remove legacy quota fields from the function's return signature.
-- The backend controller has been updated to no longer depend on these.

DROP FUNCTION IF EXISTS public.get_current_quota(UUID);

CREATE OR REPLACE FUNCTION public.get_current_quota(p_user_id UUID)
RETURNS TABLE (
  quota_id UUID,
  user_id UUID,
  tier TEXT,
  period_start_date DATE,
  period_end_date DATE,

  -- Unified credits (primary)
  credits_total INT,
  credits_remaining INT,
  credits_used INT,

  -- Tier config
  display_name TEXT,
  allowed_providers TEXT[],

  -- Pricing & profitability
  monthly_price NUMERIC,
  profit_margin NUMERIC
)
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.id as quota_id,
    uq.user_id,
    uq.tier,
    uq.period_start_date,
    uq.period_end_date,

    -- Unified credits
    tc.monthly_credits_included as credits_total,
    uq.credits as credits_remaining,
    (tc.monthly_credits_included - uq.credits) as credits_used,

    -- Tier config
    tc.display_name,
    tc.allowed_providers,

    -- Pricing & profitability
    tc.monthly_price,
    tc.profit_margin
  FROM public.user_quotas uq
  JOIN public.tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.get_current_quota(UUID) TO authenticated;

COMMENT ON FUNCTION public.get_current_quota(UUID) IS
'Returns current quota information for a user with unified credits system.
Updated in migration 009 to remove legacy quota fields.';

-- ============================================================================
-- STEP 2: Update `log_usage_and_deduct_credits` function
-- ============================================================================
-- Purpose: Remove `service_type` and `cost_cents` from the INSERT statement.
-- The backend services no longer provide these values.

DROP FUNCTION IF EXISTS public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR);

CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id UUID,
  p_book_id UUID,
  p_operation_type VARCHAR,
  p_model_name VARCHAR,
  p_input_tokens INT,
  p_output_tokens INT,
  p_cost_dollars NUMERIC,
  p_provider VARCHAR DEFAULT 'unknown',
  p_endpoint VARCHAR DEFAULT '/api/unknown'
)
RETURNS TABLE (
  usage_log_id UUID,
  success BOOLEAN,
  credits_deducted INT,
  credits_remaining INT,
  error_message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_credits_to_deduct INT;
  v_log_id UUID;
  v_success BOOLEAN;
  v_remaining INT;
  v_message VARCHAR;
BEGIN
  -- Calculate credits from dollars (100,000:1 ratio)
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);

  -- Deduct credits
  SELECT deduct_user_credits.success, deduct_user_credits.credits_remaining, deduct_user_credits.message
  INTO v_success, v_remaining, v_message
  FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type);

  -- Log usage regardless of credit deduction success
  INSERT INTO public.usage_logs (
    user_id,
    book_id,
    provider,
    endpoint,
    operation_type,
    model_name,
    input_tokens,
    output_tokens,
    cost_dollars,
    credits_deducted,
    success,
    error_message
  ) VALUES (
    p_user_id,
    p_book_id,
    p_provider,
    p_endpoint,
    p_operation_type,
    p_model_name,
    p_input_tokens,
    p_output_tokens,
    p_cost_dollars,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    v_success,
    CASE WHEN NOT v_success THEN v_message ELSE NULL END
  ) RETURNING id INTO v_log_id;

  -- Return result
  RETURN QUERY SELECT
    v_log_id,
    v_success,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    COALESCE(v_remaining, 0),
    CASE WHEN NOT v_success THEN v_message ELSE NULL END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR) TO authenticated;

COMMENT ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR) IS
'Logs usage and deducts credits in atomic transaction.
Updated in migration 009 to remove legacy columns `service_type` and `cost_cents`.';


-- ============================================================================
-- STEP 3: Drop legacy columns from `user_quotas`
-- ============================================================================

ALTER TABLE public.user_quotas
  DROP COLUMN IF EXISTS llm_budget_cents,
  DROP COLUMN IF EXISTS llm_spent_cents,
  DROP COLUMN IF EXISTS llm_budget_spent_dollars,
  DROP COLUMN IF EXISTS tts_call_limit,
  DROP COLUMN IF EXISTS tts_calls_used;

-- ============================================================================
-- STEP 4: Drop legacy columns from `usage_logs`
-- ============================================================================

ALTER TABLE public.usage_logs
  DROP COLUMN IF EXISTS cost_cents,
  DROP COLUMN IF EXISTS service_type;

-- ============================================================================
-- STEP 5: Drop legacy functions
-- ============================================================================

DROP FUNCTION IF EXISTS public.increment_llm_spent(UUID, INT);
DROP FUNCTION IF EXISTS public.increment_tts_calls(UUID, INT);


-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
-- The database schema has been cleaned of legacy quota columns.
-- The application code (backend) should have been deployed prior to this migration.
-- ============================================================================


-- ============================================================================
-- ROLLBACK SCRIPT
-- ============================================================================
-- Purpose: Reverts the changes made in this migration in case of an emergency.
-- To execute, run the SQL commands below.
/*

-- STEP 1: Add columns back to `user_quotas`
ALTER TABLE public.user_quotas
  ADD COLUMN IF NOT EXISTS llm_budget_cents INT,
  ADD COLUMN IF NOT EXISTS llm_spent_cents INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS llm_budget_spent_dollars NUMERIC(15,6) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tts_call_limit INT,
  ADD COLUMN IF NOT EXISTS tts_calls_used INT NOT NULL DEFAULT 0;

-- STEP 2: Add columns back to `usage_logs`
ALTER TABLE public.usage_logs
  ADD COLUMN IF NOT EXISTS cost_cents INT,
  ADD COLUMN IF NOT EXISTS service_type TEXT CHECK (service_type IN ('llm', 'tts'));

-- STEP 3: Recreate dropped functions `increment_llm_spent` and `increment_tts_calls`
CREATE OR REPLACE FUNCTION public.increment_llm_spent(
  p_user_id UUID,
  p_amount_cents INT
)
RETURNS VOID
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.user_quotas
  SET llm_spent_cents = llm_spent_cents + p_amount_cents
  WHERE user_id = p_user_id
    AND period_start_date <= CURRENT_DATE
    AND period_end_date > CURRENT_DATE;
    
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active quota found for user: %', p_user_id;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.increment_tts_calls(
  p_user_id UUID,
  p_delta INT DEFAULT 1
)
RETURNS VOID
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.user_quotas
  SET tts_calls_used = tts_calls_used + p_delta
  WHERE user_id = p_user_id
    AND period_start_date <= CURRENT_DATE
    AND period_end_date > CURRENT_DATE;
    
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active quota found for user: %', p_user_id;
  END IF;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.increment_llm_spent(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_tts_calls(UUID, INT) TO authenticated;

-- STEP 4: Revert `get_current_quota` to its previous state (from migration 008b)
DROP FUNCTION IF EXISTS public.get_current_quota(UUID);
CREATE OR REPLACE FUNCTION public.get_current_quota(p_user_id UUID)
RETURNS TABLE (
  quota_id UUID,
  user_id UUID,
  tier TEXT,
  period_start_date DATE,
  period_end_date DATE,
  credits_total INT,
  credits_remaining INT,
  credits_used INT,
  llm_budget_cents INT,
  llm_spent_cents INT,
  tts_call_limit INT,
  tts_calls_used INT,
  display_name TEXT,
  allowed_providers TEXT[],
  monthly_price NUMERIC,
  profit_margin NUMERIC
)
SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.id as quota_id, uq.user_id, uq.tier, uq.period_start_date, uq.period_end_date,
    tc.monthly_credits_included as credits_total, uq.credits as credits_remaining, (tc.monthly_credits_included - uq.credits) as credits_used,
    uq.llm_budget_cents, uq.llm_spent_cents, uq.tts_call_limit, uq.tts_calls_used,
    tc.display_name, tc.allowed_providers, tc.monthly_price, tc.profit_margin
  FROM public.user_quotas uq
  JOIN public.tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id AND uq.period_start_date <= CURRENT_DATE AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION public.get_current_quota(UUID) TO authenticated;

-- STEP 5: Revert `log_usage_and_deduct_credits` to its previous state (from migration 008c)
DROP FUNCTION IF EXISTS public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR);
CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id UUID, p_book_id UUID, p_operation_type VARCHAR, p_model_name VARCHAR, p_input_tokens INT, p_output_tokens INT, p_cost_dollars NUMERIC, p_provider VARCHAR DEFAULT 'unknown', p_endpoint VARCHAR DEFAULT '/api/unknown'
)
RETURNS TABLE (
  usage_log_id UUID, success BOOLEAN, credits_deducted INT, credits_remaining INT, error_message VARCHAR
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_credits_to_deduct INT; v_log_id UUID; v_success BOOLEAN; v_remaining INT; v_message VARCHAR;
BEGIN
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);
  SELECT d.success, d.credits_remaining, d.message INTO v_success, v_remaining, v_message FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type) d;
  INSERT INTO public.usage_logs (
    user_id, book_id, service_type, provider, endpoint, operation_type, model_name, input_tokens, output_tokens, cost_cents, cost_dollars, credits_deducted, success, error_message
  ) VALUES (
    p_user_id, p_book_id, CASE WHEN p_operation_type = 'llm_call' THEN 'llm' ELSE p_operation_type END, p_provider, p_endpoint, p_operation_type, p_model_name, p_input_tokens, p_output_tokens, ROUND(p_cost_dollars * 100), p_cost_dollars, CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END, v_success, CASE WHEN NOT v_success THEN v_message ELSE NULL END
  ) RETURNING id INTO v_log_id;
  RETURN QUERY SELECT v_log_id, v_success, CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END, COALESCE(v_remaining, 0), CASE WHEN NOT v_success THEN v_message ELSE NULL END;
END;
$$;
GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR) TO authenticated;

*/
