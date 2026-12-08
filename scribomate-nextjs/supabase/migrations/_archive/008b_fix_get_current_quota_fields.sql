-- Migration: 008b_fix_get_current_quota_fields.sql
-- Purpose: Fix field names and add missing fields to get_current_quota()
-- Date: 2025-11-20
--
-- Problem:
-- - Migration 008 returns fields with names that don't match what TypeScript expects
-- - Missing monthly_price and profit_margin from tier_configs
--
-- Changes:
-- 1. Add monthly_price and profit_margin to return type
-- 2. Keep field names consistent (credits_total, credits_remaining, credits_used)
-- 3. Backend code will be updated to use these correct field names

-- ============================================================================
-- STEP 1: Update get_current_quota function with correct field names
-- ============================================================================

-- Drop existing function first (return type changes)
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

  -- Legacy fields (deprecated, kept for backward compatibility)
  llm_budget_cents INT,
  llm_spent_cents INT,
  tts_call_limit INT,
  tts_calls_used INT,

  -- Tier config
  display_name TEXT,
  allowed_providers TEXT[],

  -- Pricing & profitability (added in 008b)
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

    -- Legacy fields (for backward compatibility)
    uq.llm_budget_cents,
    uq.llm_spent_cents,
    uq.tts_call_limit,
    uq.tts_calls_used,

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

-- Grant execution to authenticated users
GRANT EXECUTE ON FUNCTION public.get_current_quota(UUID) TO authenticated;

-- ============================================================================
-- STEP 2: Verify the changes
-- ============================================================================

-- You can test this function by running:
-- SELECT * FROM public.get_current_quota('your-user-id'::uuid);

COMMENT ON FUNCTION public.get_current_quota(UUID) IS
'Returns current quota information for a user with unified credits system.
Returns fields: credits_total, credits_remaining, credits_used (use these, not legacy fields).
Also includes monthly_price and profit_margin for analytics.
Updated in 008b to fix field names and add missing pricing fields.';
