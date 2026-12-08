-- Migration: 007_add_increment_user_credits_function.sql
-- Purpose: Add RPC function to increment user credits during tier upgrade
-- Date: 2025-11-18
--
-- This function atomically increments a user's credits when they upgrade their tier.
-- It ensures data consistency and provides proper error handling.

-- ============================================================================
-- Drop existing increment_user_credits function if it exists
-- ============================================================================

DROP FUNCTION IF EXISTS public.increment_user_credits(UUID, INT) CASCADE;

-- ============================================================================
-- Create increment_user_credits RPC function
-- ============================================================================

CREATE FUNCTION public.increment_user_credits(
  p_user_id UUID,
  p_credits_to_add INT
)
RETURNS TABLE (
  success BOOLEAN,
  credits_remaining INT,
  message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
BEGIN
  -- Get current quota for user (get the LATEST quota record)
  SELECT q.credits
  INTO v_current_credits
  FROM public.user_quotas q
  WHERE q.user_id = p_user_id
  ORDER BY q.updated_at DESC
  LIMIT 1;

  -- If no quota found, return error
  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'No quota record found for user'::VARCHAR;
    RETURN;
  END IF;

  -- Increment credits
  v_new_credits := v_current_credits + p_credits_to_add;

  -- Update user quotas with new credits (update LATEST record)
  UPDATE public.user_quotas
  SET credits = v_new_credits,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND id = (
      SELECT id FROM public.user_quotas
      WHERE user_id = p_user_id
      ORDER BY updated_at DESC
      LIMIT 1
    );

  -- Return success with new credit count
  RETURN QUERY SELECT true, v_new_credits, 'Credits incremented successfully'::VARCHAR;
END;
$$;

-- ============================================================================
-- Drop upgrade_user_tier_atomic function if it exists
-- ============================================================================

DROP FUNCTION IF EXISTS public.upgrade_user_tier_atomic(UUID, VARCHAR, INT) CASCADE;

-- ============================================================================
-- Create upgrade_user_tier_atomic function (transaction-safe)
-- ============================================================================

CREATE FUNCTION public.upgrade_user_tier_atomic(
  p_user_id UUID,
  p_new_tier VARCHAR,
  p_credits_to_add INT
)
RETURNS TABLE (
  success BOOLEAN,
  message VARCHAR,
  tier_updated VARCHAR,
  credits_added INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_previous_tier VARCHAR;
BEGIN
  -- Start transaction: Get previous tier
  SELECT up.tier
  INTO v_previous_tier
  FROM public.user_profiles up
  WHERE up.id = p_user_id
  FOR UPDATE; -- Lock the row to prevent concurrent updates

  IF v_previous_tier IS NULL THEN
    RETURN QUERY SELECT false, 'User profile not found'::VARCHAR, NULL, 0;
    RETURN;
  END IF;

  -- Check if user has a quota record, if not create one
  IF NOT EXISTS (
    SELECT 1 FROM public.user_quotas
    WHERE user_id = p_user_id
  ) THEN
    -- Create new quota record with credits
    INSERT INTO public.user_quotas (
      user_id,
      tier,
      credits,
      period_start_date,
      period_end_date,
      created_at,
      updated_at
    ) VALUES (
      p_user_id,
      p_new_tier,
      p_credits_to_add,
      CURRENT_DATE,
      CURRENT_DATE + INTERVAL '1 month',
      NOW(),
      NOW()
    );
  ELSE
    -- Update existing quota record - add credits to existing balance AND update tier
    UPDATE public.user_quotas
    SET credits = credits + p_credits_to_add,
        tier = p_new_tier,
        updated_at = NOW()
    WHERE user_id = p_user_id;
  END IF;

  -- Update tier in user_profiles
  UPDATE public.user_profiles
  SET tier = p_new_tier,
      updated_at = NOW()
  WHERE id = p_user_id;

  -- Return success with details
  RETURN QUERY SELECT
    true,
    format('User upgraded from %s to %s with %s credits', COALESCE(v_previous_tier, 'unknown'), p_new_tier, p_credits_to_add)::VARCHAR,
    p_new_tier,
    p_credits_to_add;
END;
$$;

-- ============================================================================
-- Drop existing subscription_history table and trigger if they exist
-- ============================================================================

DROP TRIGGER IF EXISTS tr_log_subscription_upgrade ON public.user_profiles CASCADE;
DROP FUNCTION IF EXISTS public.log_subscription_upgrade() CASCADE;
DROP TABLE IF EXISTS public.subscription_history CASCADE;

-- ============================================================================
-- Create subscription_history table for audit trail
-- ============================================================================

CREATE TABLE public.subscription_history (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,

  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,

  -- Upgrade details
  previous_tier VARCHAR(50),
  new_tier VARCHAR(50) NOT NULL,
  credits_added INT DEFAULT 0,

  -- Metadata
  upgrade_reason VARCHAR(255), -- 'manual_upgrade', 'trial_ended', 'renewal', etc.
  payment_reference VARCHAR(255), -- Stripe transaction ID, etc.

  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create indices for fast lookups
CREATE INDEX IF NOT EXISTS idx_subscription_history_user_id
  ON public.subscription_history(user_id);

CREATE INDEX IF NOT EXISTS idx_subscription_history_created_at
  ON public.subscription_history(created_at DESC);

-- Enable RLS on subscription_history
ALTER TABLE public.subscription_history ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can view their own subscription history
DROP POLICY IF EXISTS "subscription_history_user_view" ON public.subscription_history;

CREATE POLICY "subscription_history_user_view"
  ON public.subscription_history
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- ============================================================================
-- Create trigger to log subscription upgrades
-- ============================================================================

CREATE OR REPLACE FUNCTION public.log_subscription_upgrade()
RETURNS TRIGGER AS $$
BEGIN
  -- Log the upgrade to subscription_history when tier changes
  IF NEW.tier <> OLD.tier THEN
    INSERT INTO public.subscription_history (
      user_id,
      previous_tier,
      new_tier,
      upgrade_reason
    ) VALUES (
      NEW.id,
      OLD.tier,
      NEW.tier,
      'manual_upgrade'
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger on user_profiles tier updates
DROP TRIGGER IF EXISTS tr_log_subscription_upgrade ON public.user_profiles;

CREATE TRIGGER tr_log_subscription_upgrade
AFTER UPDATE OF tier ON public.user_profiles
FOR EACH ROW
EXECUTE FUNCTION public.log_subscription_upgrade();
