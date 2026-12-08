-- ============================================================================
-- Migration: Fix handle_new_profile ON CONFLICT clause
-- ============================================================================
-- The function was using ON CONFLICT (user_id), but bill_quota_balances has
-- a unique constraint on (user_id, period_start_date), not just user_id.
-- This caused "there is no unique or exclusion constraint matching the
-- ON CONFLICT specification" error during user registration.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_monthly_credits INT;
  v_period_start DATE := CURRENT_DATE;
BEGIN
  -- Get the monthly credits for the user's tier
  SELECT monthly_credits_included INTO v_monthly_credits
  FROM public.bill_tier_configs
  WHERE tier = NEW.tier;

  -- Create or update the quota balance for the current period
  -- Using the composite unique key (user_id, period_start_date)
  INSERT INTO public.bill_quota_balances (user_id, tier, credits, period_start_date, created_at, updated_at)
  VALUES (NEW.id, NEW.tier, COALESCE(v_monthly_credits, 0), v_period_start, NOW(), NOW())
  ON CONFLICT (user_id, period_start_date) DO UPDATE SET
    tier = EXCLUDED.tier,
    credits = EXCLUDED.credits,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.handle_new_profile() IS
'Trigger function called after INSERT on user_profiles. Creates initial quota balance for the new user.';
