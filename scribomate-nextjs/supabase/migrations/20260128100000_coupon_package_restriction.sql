-- ============================================================================
-- Migration: Coupon Package Restriction
-- Description: Add package validation to validate_coupon function and return
--              applicable_packages for frontend display
-- Date: 2026-01-28
-- ============================================================================

-- Drop existing function to recreate with new signature
DROP FUNCTION IF EXISTS public.validate_coupon(text, uuid);
DROP FUNCTION IF EXISTS public.validate_coupon(text, uuid, text);

-- Recreate validate_coupon with optional package_id parameter
CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_coupon_code text,
  p_user_id uuid DEFAULT NULL,
  p_package_id text DEFAULT NULL
)
RETURNS TABLE(
  valid boolean,
  coupon_id uuid,
  coupon_type text,
  discount_percent numeric,
  credits_amount integer,
  owner_user_id uuid,
  referrer_credit_percent numeric,
  applicable_packages text[],
  message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_coupon RECORD;
BEGIN
  -- Find coupon (case-insensitive)
  SELECT * INTO v_coupon
  FROM public.bill_coupon_codes c
  WHERE UPPER(c.code) = UPPER(p_coupon_code);

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, NULL::text[], 'Coupon not found'::text;
    RETURN;
  END IF;

  -- Check if coupon is active
  IF NOT v_coupon.is_active THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'Coupon is inactive'::text;
    RETURN;
  END IF;

  -- Check expiration
  IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW() THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'Coupon has expired'::text;
    RETURN;
  END IF;

  -- Check global usage limit
  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'Coupon usage limit reached'::text;
    RETURN;
  END IF;

  -- Check per-user usage limit
  IF p_user_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.bill_coupon_usages bcu WHERE bcu.coupon_id = v_coupon.id AND bcu.user_id = p_user_id) THEN
      RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'Coupon already used by this user'::text;
      RETURN;
    END IF;
  END IF;

  -- Check user restriction (personalized coupon)
  IF v_coupon.restricted_to_user_id IS NOT NULL AND p_user_id IS NOT NULL THEN
    IF v_coupon.restricted_to_user_id != p_user_id THEN
      RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'Coupon is not valid for this user'::text;
      RETURN;
    END IF;
  END IF;

  -- Check if user is trying to use their own referral code
  IF v_coupon.owner_user_id IS NOT NULL AND p_user_id IS NOT NULL THEN
    IF v_coupon.owner_user_id = p_user_id THEN
      RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'You cannot use your own referral code'::text;
      RETURN;
    END IF;
  END IF;

  -- Check first purchase only restriction
  IF v_coupon.is_first_purchase_only AND p_user_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.bill_credit_purchases bcp
      WHERE bcp.user_id = p_user_id
      AND bcp.payment_status = 'completed'
    ) THEN
      RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'Coupon is only valid for first purchase'::text;
      RETURN;
    END IF;
  END IF;

  -- NEW: Check package restriction
  -- If applicable_packages is NULL or empty, coupon is valid for all packages
  -- If applicable_packages has values and p_package_id is provided, check if package is in the list
  IF p_package_id IS NOT NULL
     AND v_coupon.applicable_packages IS NOT NULL
     AND array_length(v_coupon.applicable_packages, 1) > 0 THEN
    IF NOT (p_package_id = ANY(v_coupon.applicable_packages)) THEN
      RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, v_coupon.applicable_packages, 'Coupon is not valid for this package'::text;
      RETURN;
    END IF;
  END IF;

  -- All checks passed - return full coupon details
  RETURN QUERY SELECT
    true,
    v_coupon.id,
    v_coupon.coupon_type::text,
    v_coupon.discount_percent,
    v_coupon.fixed_credits_amount,
    v_coupon.owner_user_id,
    v_coupon.referrer_credit_percent,
    v_coupon.applicable_packages,
    'Coupon is valid'::text;
END;
$$;

COMMENT ON FUNCTION public.validate_coupon(text, uuid, text) IS
  'Validates a coupon code with optional package restriction check. Returns coupon details including applicable_packages for UI display.';
