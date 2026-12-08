-- Migration: 008_unified_credits_system.sql
-- Purpose: Refactor quota system to use unified credits instead of separate LLM/TTS quotas
-- Date: 2025-11-20
--
-- Changes:
-- 1. Update get_current_quota() to return unified credits structure
-- 2. Add helper function to get credits summary
-- 3. Deprecate separate LLM/TTS tracking (keep for backward compatibility)

-- ============================================================================
-- STEP 1: Update get_current_quota function for unified credits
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
  allowed_providers TEXT[]
)
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_credits_total INT;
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
    tc.allowed_providers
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
-- STEP 2: Create helper function to get simple credits summary
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_user_credits_summary(p_user_id UUID)
RETURNS TABLE (
  credits_remaining INT,
  credits_total INT,
  credits_used INT,
  tier TEXT,
  period_end_date DATE
)
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.credits as credits_remaining,
    tc.monthly_credits_included as credits_total,
    (tc.monthly_credits_included - uq.credits) as credits_used,
    uq.tier,
    uq.period_end_date
  FROM public.user_quotas uq
  JOIN public.tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- Grant execution to authenticated users
GRANT EXECUTE ON FUNCTION public.get_user_credits_summary(UUID) TO authenticated;

-- ============================================================================
-- STEP 3: Fix any quotas with invalid period_end_date
-- ============================================================================

-- Fix quotas where period_end_date <= period_start_date
-- Set period_end_date to 1 month after period_start_date
UPDATE public.user_quotas
SET
  period_end_date = period_start_date + INTERVAL '1 month',
  updated_at = NOW()
WHERE period_end_date <= period_start_date;

-- ============================================================================
-- STEP 4: Create trigger to auto-set period_end_date on insert
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_quota_period_end_date()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- If period_end_date is not set or is <= period_start_date, set it to 1 month later
  IF NEW.period_end_date IS NULL OR NEW.period_end_date <= NEW.period_start_date THEN
    NEW.period_end_date := NEW.period_start_date + INTERVAL '1 month';
  END IF;
  RETURN NEW;
END;
$$;

-- Drop trigger if exists to avoid conflicts
DROP TRIGGER IF EXISTS trg_set_quota_period_end_date ON public.user_quotas;

-- Create trigger for new quota inserts
CREATE TRIGGER trg_set_quota_period_end_date
  BEFORE INSERT OR UPDATE ON public.user_quotas
  FOR EACH ROW
  EXECUTE FUNCTION public.set_quota_period_end_date();

-- ============================================================================
-- STEP 5: Documentation
-- ============================================================================

-- UNIFIED CREDITS SYSTEM:
-- - Primary field: user_quotas.credits (remaining credits)
-- - Total credits: tier_configs.monthly_credits_included
-- - Credits used: total - remaining
--
-- CONVERSION:
-- - 100,000 credits = $1.00
-- - All operations (LLM, TTS, etc.) deduct from unified credits
--
-- LEGACY SUPPORT:
-- - llm_budget_cents, llm_spent_cents, tts_call_limit, tts_calls_used
-- - Kept in database for backward compatibility
-- - NOT used in new credit calculations
--
-- FUNCTIONS:
-- - get_current_quota(): Returns full quota with unified credits
-- - get_user_credits_summary(): Returns simple credits summary
-- - deduct_user_credits(): Deducts from unified credits
