-- R42 / lj01 — Update get_current_quota to subtract reserved_credits
--
-- The existing function returns credits_remaining = bill_quota_balances.credits.
-- We change the semantics to: credits_remaining = credits - reserved_credits.
-- A new column credits_reserved is appended at the end of the returned table
-- so consumers (UI, withQuotaTracking) can inspect the reserved amount if needed.
--
-- All existing columns and their order remain unchanged — this is an additive
-- migration. See docs/stories/lj01_db-foundation.md.
--
-- DROP + CREATE is used (not CREATE OR REPLACE) because adding a column to
-- the RETURNS TABLE row type is not allowed in a replace.

DROP FUNCTION IF EXISTS public.get_current_quota(UUID);

CREATE FUNCTION public.get_current_quota(p_user_id UUID)
RETURNS TABLE(
  quota_id UUID,
  user_id UUID,
  tier TEXT,
  period_start_date DATE,
  period_end_date DATE,
  credits_total INT,
  credits_remaining INT,
  credits_used INT,
  display_name TEXT,
  allowed_providers TEXT[],
  monthly_price NUMERIC,
  profit_margin NUMERIC,
  credits_reserved INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.id AS quota_id,
    uq.user_id,
    uq.tier,
    uq.period_start_date,
    uq.period_end_date,
    tc.monthly_credits_included AS credits_total,
    GREATEST(uq.credits - COALESCE(uq.reserved_credits, 0), 0) AS credits_remaining,
    (tc.monthly_credits_included - uq.credits) AS credits_used,
    tc.display_name,
    tc.allowed_providers,
    tc.monthly_price,
    tc.profit_margin,
    COALESCE(uq.reserved_credits, 0) AS credits_reserved
  FROM public.bill_quota_balances uq
  JOIN public.bill_tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$;

COMMENT ON FUNCTION public.get_current_quota(UUID) IS
  'Returns the active quota period for a user. credits_remaining is effective (credits - reserved_credits). credits_reserved exposes the in-flight reservation amount for debugging.';
