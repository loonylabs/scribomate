-- ============================================================================
-- Migration: Fix validate_coupon ambiguous column reference
-- Description: Fix "column reference coupon_id is ambiguous" error by using table alias
--              Also add missing return fields needed by PurchaseService
-- Date: 2026-01-27
-- ============================================================================

DROP FUNCTION IF EXISTS public.validate_coupon(text, uuid);

CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_coupon_code text,
  p_user_id uuid DEFAULT NULL
)
RETURNS TABLE(
  valid boolean,
  coupon_id uuid,
  coupon_type text,
  discount_percent numeric,
  credits_amount integer,
  owner_user_id uuid,
  referrer_credit_percent numeric,
  message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_coupon RECORD;
BEGIN
  SELECT * INTO v_coupon
  FROM public.bill_coupon_codes c
  WHERE UPPER(c.code) = UPPER(p_coupon_code);

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, 'Coupon not found'::text;
    RETURN;
  END IF;

  IF NOT v_coupon.is_active THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, 'Coupon is inactive'::text;
    RETURN;
  END IF;

  IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW() THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, 'Coupon has expired'::text;
    RETURN;
  END IF;

  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, 'Coupon usage limit reached'::text;
    RETURN;
  END IF;

  -- FIX: Use table alias to avoid ambiguous column reference
  IF p_user_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.bill_coupon_usages bcu WHERE bcu.coupon_id = v_coupon.id AND bcu.user_id = p_user_id) THEN
      RETURN QUERY SELECT false, v_coupon.id, NULL::text, NULL::numeric, NULL::integer, NULL::uuid, NULL::numeric, 'Coupon already used by this user'::text;
      RETURN;
    END IF;
  END IF;

  -- Return all fields needed by PurchaseService
  RETURN QUERY SELECT
    true,
    v_coupon.id,
    v_coupon.coupon_type::text,
    v_coupon.discount_percent,
    v_coupon.fixed_credits_amount,
    v_coupon.owner_user_id,
    v_coupon.referrer_credit_percent,
    'Coupon is valid'::text;
END;
$$;

COMMENT ON FUNCTION public.validate_coupon(text, uuid) IS 'Validates a coupon code and returns full coupon details for PurchaseService';
