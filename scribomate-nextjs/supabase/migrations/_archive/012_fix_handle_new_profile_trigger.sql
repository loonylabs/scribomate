-- Migration: 012_fix_handle_new_profile_trigger.sql
-- Purpose: Update handle_new_profile trigger to compatible with Unified Credits System
-- Date: 2025-11-21
-- Description: Migration 009 dropped legacy columns (llm_budget_cents, tts_call_limit) 
--              but the handle_new_profile trigger was still trying to insert into them.
--              This caused registration to fail for new users.

CREATE OR REPLACE FUNCTION public.handle_new_profile()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tier_config RECORD;
BEGIN
  -- Get tier configuration
  SELECT * INTO tier_config FROM public.tier_configs WHERE tier = NEW.tier;
  
  IF tier_config IS NULL THEN
    RAISE EXCEPTION 'Tier configuration not found for tier: %', NEW.tier;
  END IF;
  
  -- Create initial quota for current month
  -- FIXED: Removed legacy columns llm_budget_cents/tts_call_limit
  -- FIXED: Added credits column from tier config
  INSERT INTO public.user_quotas (
    user_id,
    tier,
    period_start_date,
    period_end_date,
    credits
  ) VALUES (
    NEW.id,
    NEW.tier,
    CURRENT_DATE,
    (CURRENT_DATE + INTERVAL '1 month')::DATE,
    COALESCE(tier_config.monthly_credits_included, 0)
  )
  ON CONFLICT (user_id, period_start_date) DO NOTHING;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
