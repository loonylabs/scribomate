-- Migration: Coupon Delete & Audit Trail
--
-- Changes:
-- 1. Add coupon_code TEXT to bill_partner_commissions (audit trail)
-- 2. Add coupon_code TEXT to bill_referral_rewards (audit trail)
-- 3. Backfill existing rows from bill_coupon_codes
-- 4. Fix FK on bill_credit_purchases to ON DELETE SET NULL (enables hard delete)
-- 5. Update RPC record_referral_commission to write coupon_code
-- 6. Update RPC process_user_referral_reward to write coupon_code

-- =============================================================================
-- 1. Add coupon_code columns for audit trail
-- =============================================================================

ALTER TABLE public.bill_partner_commissions
  ADD COLUMN IF NOT EXISTS coupon_code TEXT;

ALTER TABLE public.bill_referral_rewards
  ADD COLUMN IF NOT EXISTS coupon_code TEXT;

-- =============================================================================
-- 2. Backfill existing rows
-- =============================================================================

UPDATE public.bill_partner_commissions pc
SET coupon_code = c.code
FROM public.bill_coupon_codes c
WHERE pc.coupon_id = c.id AND pc.coupon_code IS NULL;

UPDATE public.bill_referral_rewards rr
SET coupon_code = c.code
FROM public.bill_coupon_codes c
WHERE rr.coupon_id = c.id AND rr.coupon_code IS NULL;

-- =============================================================================
-- 3. Fix FK on bill_credit_purchases: NO ACTION → ON DELETE SET NULL
-- =============================================================================

ALTER TABLE public.bill_credit_purchases
  DROP CONSTRAINT bill_credit_purchases_coupon_id_fkey;

ALTER TABLE public.bill_credit_purchases
  ADD CONSTRAINT bill_credit_purchases_coupon_id_fkey
  FOREIGN KEY (coupon_id) REFERENCES public.bill_coupon_codes(id) ON DELETE SET NULL;

-- =============================================================================
-- 4. Update record_referral_commission to write coupon_code
-- =============================================================================

CREATE OR REPLACE FUNCTION public.record_referral_commission(p_purchase_id uuid, p_coupon_id uuid)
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
  v_commission_amount INT;
  v_commission_id UUID;
BEGIN
  -- Get coupon with referrer info
  SELECT c.*, c.referrer_id, c.commission_percent as coupon_commission
  INTO v_coupon
  FROM public.bill_coupon_codes c
  WHERE c.id = p_coupon_id;

  -- No coupon or no referrer linked
  IF v_coupon IS NULL OR v_coupon.referrer_id IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'No referrer linked to coupon'::TEXT;
    RETURN;
  END IF;

  -- Get partner
  SELECT * INTO v_partner
  FROM public.bill_partner_accounts
  WHERE id = v_coupon.referrer_id AND status = 'approved';

  IF v_partner IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Partner not found or not approved'::TEXT;
    RETURN;
  END IF;

  -- Get purchase
  SELECT * INTO v_purchase
  FROM public.bill_credit_purchases
  WHERE id = p_purchase_id AND payment_status = 'completed';

  IF v_purchase IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Purchase not found or not completed'::TEXT;
    RETURN;
  END IF;

  -- Check if commission already exists
  IF EXISTS (SELECT 1 FROM public.bill_partner_commissions WHERE purchase_id = p_purchase_id) THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Commission already recorded for this purchase'::TEXT;
    RETURN;
  END IF;

  -- Determine commission rate (coupon override > partner default)
  v_commission_percent := COALESCE(v_coupon.coupon_commission, v_partner.default_commission_percent);

  -- Calculate commission amount
  v_commission_amount := ROUND(v_purchase.price_cents * (v_commission_percent / 100));

  -- Skip if no commission to pay
  IF v_commission_amount <= 0 THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Commission amount is zero'::TEXT;
    RETURN;
  END IF;

  -- Record commission (now includes coupon_code for audit trail)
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
    v_purchase.price_cents,
    v_commission_percent,
    v_commission_amount,
    'pending'
  ) RETURNING id INTO v_commission_id;

  -- Update partner total_earned
  UPDATE public.bill_partner_accounts
  SET total_earned = total_earned + (v_commission_amount / 100.0),
      updated_at = NOW()
  WHERE id = v_partner.id;

  RETURN QUERY SELECT true, v_commission_id, v_commission_amount,
    format('Commission of %s cents recorded for partner %s', v_commission_amount, v_partner.name)::TEXT;
END;
$function$;

-- =============================================================================
-- 5. Update process_user_referral_reward to write coupon_code
-- =============================================================================

CREATE OR REPLACE FUNCTION public.process_user_referral_reward(p_purchase_id uuid, p_coupon_id uuid)
 RETURNS TABLE(success boolean, message text, credits_rewarded integer, referrer_user_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_coupon RECORD;
    v_purchase RECORD;
    v_credits_to_reward INTEGER;
    v_ledger_id BIGINT;
    v_reward_id UUID;
BEGIN
    -- Get coupon details
    SELECT * INTO v_coupon
    FROM public.bill_coupon_codes
    WHERE id = p_coupon_id;

    IF v_coupon IS NULL THEN
        RETURN QUERY SELECT false, 'Coupon not found'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Check if this is a user referral code (has owner_user_id and referrer_credit_percent)
    IF v_coupon.owner_user_id IS NULL OR v_coupon.referrer_credit_percent IS NULL THEN
        RETURN QUERY SELECT false, 'Not a user referral code'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Get purchase details
    SELECT * INTO v_purchase
    FROM public.bill_credit_purchases
    WHERE id = p_purchase_id AND payment_status = 'completed';

    IF v_purchase IS NULL THEN
        RETURN QUERY SELECT false, 'Purchase not found or not completed'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Check if reward already given
    IF EXISTS(
        SELECT 1 FROM public.bill_referral_rewards
        WHERE purchase_id = p_purchase_id AND referrer_user_id = v_coupon.owner_user_id
    ) THEN
        RETURN QUERY SELECT false, 'Reward already processed'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Calculate credits to reward (percentage of purchased credits)
    v_credits_to_reward := ROUND(v_purchase.credits_purchased * (v_coupon.referrer_credit_percent / 100));

    IF v_credits_to_reward <= 0 THEN
        RETURN QUERY SELECT false, 'No credits to reward'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Add credits to referrer using existing function
    SELECT l.ledger_id INTO v_ledger_id
    FROM public.add_credits_to_user(
        v_coupon.owner_user_id,
        v_credits_to_reward,
        'referral_bonus',
        NULL,
        jsonb_build_object(
            'purchase_id', p_purchase_id,
            'coupon_id', p_coupon_id,
            'referrer_credit_percent', v_coupon.referrer_credit_percent
        )
    ) l;

    -- Record the reward (now includes coupon_code for audit trail)
    INSERT INTO public.bill_referral_rewards (
        referrer_user_id,
        purchase_id,
        coupon_id,
        coupon_code,
        credits_earned,
        ledger_id
    ) VALUES (
        v_coupon.owner_user_id,
        p_purchase_id,
        p_coupon_id,
        v_coupon.code,
        v_credits_to_reward,
        v_ledger_id
    )
    RETURNING id INTO v_reward_id;

    RETURN QUERY SELECT true, 'Referral reward processed'::TEXT, v_credits_to_reward, v_coupon.owner_user_id;
END;
$function$;
