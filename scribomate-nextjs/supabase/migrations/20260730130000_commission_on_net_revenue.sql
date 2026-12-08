-- Partner commission: pay on net revenue, not on gross including VAT.
--
-- Before: ROUND(v_purchase.price_cents * percent / 100)
--
-- Two problems with that basis:
--   1. price_cents is what our config *expected* at checkout, not what the
--      customer paid. Lemon Squeezy is the merchant of record and decides the
--      final amount, VAT included.
--   2. It is a gross amount. Paying a percentage of it means paying commission
--      on money that belongs to the tax authority and never stays with us.
--
-- New basis: paid_total_cents - paid_tax_cents, i.e. what was charged minus the
-- tax portion Lemon Squeezy reported. Self-correcting across tax situations —
-- where no tax was levied (reverse charge, non-EU buyer) gross equals net and
-- the partner earns on the full amount, which is right because we keep the full
-- amount too. No VAT rate is hardcoded anywhere.
--
-- Also: test-store orders never earn commission.
--
-- Safe to change without migrating data: zero commissions exist to date.

CREATE OR REPLACE FUNCTION public.record_referral_commission(
  p_purchase_id uuid,
  p_coupon_id uuid
)
RETURNS TABLE(success boolean, commission_id uuid, commission_amount_cents integer, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_coupon RECORD;
  v_partner RECORD;
  v_purchase RECORD;
  v_commission_percent NUMERIC(5,2);
  v_net_revenue_cents INT;
  v_commission_amount INT;
  v_commission_id UUID;
BEGIN
  -- Get coupon with referrer info
  SELECT c.*, c.referrer_id, c.commission_percent as coupon_commission
  INTO v_coupon
  FROM public.bill_coupon_codes c
  WHERE c.id = p_coupon_id;

  IF v_coupon IS NULL OR v_coupon.referrer_id IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'No referrer linked to coupon'::TEXT;
    RETURN;
  END IF;

  SELECT * INTO v_partner
  FROM public.bill_partner_accounts
  WHERE id = v_coupon.referrer_id AND status = 'approved';

  IF v_partner IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Partner not found or not approved'::TEXT;
    RETURN;
  END IF;

  SELECT * INTO v_purchase
  FROM public.bill_credit_purchases
  WHERE id = p_purchase_id AND payment_status = 'completed';

  IF v_purchase IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Purchase not found or not completed'::TEXT;
    RETURN;
  END IF;

  -- Test-store orders move no money and must not earn commission.
  IF v_purchase.is_test_mode THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Test mode purchase — no commission'::TEXT;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.bill_partner_commissions WHERE purchase_id = p_purchase_id) THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Commission already recorded for this purchase'::TEXT;
    RETURN;
  END IF;

  -- Determine commission rate (coupon override > partner default)
  v_commission_percent := COALESCE(v_coupon.coupon_commission, v_partner.default_commission_percent);

  -- Net revenue. Falls back to the expected amount for purchases recorded
  -- before paid amounts were captured; tax defaults to 0, which is correct
  -- whenever none was reported.
  v_net_revenue_cents :=
    COALESCE(v_purchase.paid_total_cents, v_purchase.price_cents)
    - COALESCE(v_purchase.paid_tax_cents, 0);

  IF v_net_revenue_cents < 0 THEN
    v_net_revenue_cents := 0;
  END IF;

  v_commission_amount := ROUND(v_net_revenue_cents * (v_commission_percent / 100));

  IF v_commission_amount <= 0 THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Commission amount is zero'::TEXT;
    RETURN;
  END IF;

  INSERT INTO public.bill_partner_commissions (
    partner_id,
    purchase_id,
    coupon_id,
    coupon_code,
    purchase_amount_cents,
    commission_percent,
    commission_amount_cents,
    status
  ) VALUES (
    v_partner.id,
    p_purchase_id,
    p_coupon_id,
    v_coupon.code,
    v_net_revenue_cents,
    v_commission_percent,
    v_commission_amount,
    'pending'
  )
  RETURNING id INTO v_commission_id;

  -- total_earned is kept in EUR, not cents — hence the division. pending_balance
  -- is a generated column (total_earned - total_paid) and must not be written.
  UPDATE public.bill_partner_accounts
  SET total_earned = COALESCE(total_earned, 0) + (v_commission_amount / 100.0),
      updated_at = NOW()
  WHERE id = v_partner.id;

  RETURN QUERY SELECT true, v_commission_id, v_commission_amount,
    format('Commission of %s cents recorded for partner %s', v_commission_amount, v_partner.name)::TEXT;
END;
$function$;

COMMENT ON FUNCTION public.record_referral_commission(uuid, uuid) IS
  'Records partner commission on net revenue (paid total minus reported tax). Test-mode purchases are skipped.';

COMMENT ON COLUMN public.bill_partner_commissions.purchase_amount_cents IS
  'Net revenue the commission was calculated from — paid total minus tax, not the gross amount charged.';
