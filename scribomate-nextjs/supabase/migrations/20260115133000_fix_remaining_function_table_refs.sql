-- ============================================================================
-- Migration: Fix remaining function table references after domain renaming
-- Description: Update all functions that STILL use old table names
-- Date: 2026-01-15
-- Branch: refactor/table-domain-renaming
-- Reason: Previous migration (20260115112527) didn't cover all functions
-- ============================================================================

-- Table name mapping:
-- auth_user_profiles       -> user_profiles
-- auth_user_achievements   -> user_achievements
-- bill_user_quotas         -> bill_quota_balances
-- bill_coupons             -> bill_coupon_codes
-- bill_referral_partners   -> bill_partner_accounts
-- bill_commissions         -> bill_partner_commissions
-- bill_payouts             -> bill_partner_payouts
-- bill_user_referral_rewards -> bill_referral_rewards
-- audit_tos_acceptances    -> aud_tos_acceptances
-- audit_data_deletion_log  -> aud_deletion_log

-- ============================================================================
-- 1. add_credits_to_user - Add credits and track in ledger
-- ============================================================================

CREATE OR REPLACE FUNCTION public.add_credits_to_user(
  p_user_id uuid,
  p_credits_amount integer,
  p_ledger_type text,
  p_coupon_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS TABLE(success boolean, message character varying, new_balance integer, ledger_id bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
  v_ledger_id BIGINT;
BEGIN
  SELECT COALESCE(q.credits, 0) INTO v_current_credits
  FROM public.bill_quota_balances q
  WHERE q.user_id = p_user_id
  LIMIT 1;

  v_new_credits := v_current_credits + p_credits_amount;

  UPDATE public.bill_quota_balances
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.bill_quota_balances (user_id, tier, credits, created_at, updated_at)
    VALUES (p_user_id, 'registered', v_new_credits, NOW(), NOW());
  END IF;

  INSERT INTO public.bill_credit_ledger (user_id, ledger_type, amount_change, balance_before, balance_after, reason, metadata)
  VALUES (p_user_id, p_ledger_type, p_credits_amount, v_current_credits, v_new_credits, p_ledger_type, p_metadata)
  RETURNING id INTO v_ledger_id;

  IF p_coupon_id IS NOT NULL THEN
    INSERT INTO public.bill_coupon_usages (coupon_id, user_id, ledger_id)
    VALUES (p_coupon_id, p_user_id, v_ledger_id)
    ON CONFLICT (coupon_id, user_id) DO UPDATE SET used_at = NOW();

    UPDATE public.bill_coupon_codes SET used_count = used_count + 1 WHERE id = p_coupon_id;
  END IF;

  RETURN QUERY SELECT true, 'Credits added successfully'::VARCHAR, v_new_credits, v_ledger_id;
END;
$$;

-- ============================================================================
-- 2. cleanup_old_usage_logs - Old version that uses audit_data_deletion_log
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_old_usage_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_deleted_count INT;
BEGIN
  WITH deleted AS (
    DELETE FROM public.bill_usage_logs
    WHERE created_at < NOW() - INTERVAL '6 months'
    RETURNING *
  )
  SELECT COUNT(*) INTO v_deleted_count FROM deleted;

  IF v_deleted_count > 0 THEN
    INSERT INTO public.aud_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('bill_usage_logs', 'automatic', v_deleted_count, 'Retention policy: 6 months (Art. 6 Abs. 1 lit. f DSGVO)');
  END IF;
END;
$$;

-- ============================================================================
-- 3. create_referral_coupon - Create coupon for partner
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_referral_coupon(
  p_partner_id uuid,
  p_coupon_code text,
  p_discount_percent numeric DEFAULT 10,
  p_commission_percent numeric DEFAULT NULL,
  p_description text DEFAULT NULL
)
RETURNS TABLE(success boolean, coupon_id uuid, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_partner RECORD;
  v_coupon_id UUID;
BEGIN
  -- Verify partner exists and is approved
  SELECT * INTO v_partner
  FROM public.bill_partner_accounts
  WHERE id = p_partner_id AND status = 'approved';

  IF v_partner IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Partner not found or not approved'::TEXT;
    RETURN;
  END IF;

  -- Check if code already exists
  IF EXISTS (SELECT 1 FROM public.bill_coupon_codes WHERE UPPER(code) = UPPER(p_coupon_code)) THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Coupon code already exists'::TEXT;
    RETURN;
  END IF;

  -- Create coupon
  INSERT INTO public.bill_coupon_codes (
    code,
    coupon_type,
    discount_percent,
    referrer_id,
    commission_percent,
    is_active,
    description,
    created_by
  ) VALUES (
    UPPER(p_coupon_code),
    'percent_discount',
    p_discount_percent,
    p_partner_id,
    p_commission_percent,
    true,
    COALESCE(p_description, format('Referral coupon for %s', v_partner.name)),
    v_partner.user_id
  ) RETURNING id INTO v_coupon_id;

  RETURN QUERY SELECT true, v_coupon_id, 'Referral coupon created successfully'::TEXT;
END;
$$;

-- ============================================================================
-- 4. create_user_referral_code (overload with custom_code) - User referral
-- ============================================================================

-- Drop and recreate the overloaded version that uses old names
DROP FUNCTION IF EXISTS public.create_user_referral_code(uuid, text, numeric, numeric);

CREATE OR REPLACE FUNCTION public.create_user_referral_code(
  p_user_id uuid,
  p_custom_code text DEFAULT NULL,
  p_discount_percent numeric DEFAULT 15,
  p_referrer_credit_percent numeric DEFAULT 15
)
RETURNS TABLE(success boolean, coupon_id uuid, code text, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $_$
DECLARE
    v_code TEXT;
    v_new_coupon_id UUID;
    v_user_exists BOOLEAN;
    v_existing_code_count INT;
BEGIN
    -- Verify user exists
    SELECT EXISTS(SELECT 1 FROM public.user_profiles WHERE id = p_user_id) INTO v_user_exists;
    IF NOT v_user_exists THEN
        RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'User not found'::TEXT;
        RETURN;
    END IF;

    -- Check if user already has a referral code
    SELECT COUNT(*) INTO v_existing_code_count
    FROM public.bill_coupon_codes
    WHERE owner_user_id = p_user_id AND is_active = true;

    IF v_existing_code_count > 0 THEN
        RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'You already have an active referral code'::TEXT;
        RETURN;
    END IF;

    -- Generate or validate custom code
    IF p_custom_code IS NOT NULL THEN
        v_code := UPPER(TRIM(p_custom_code));

        -- Validate format
        IF NOT v_code ~ '^[A-Z0-9]{4,20}$' THEN
            RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'Invalid code format. Use 4-20 alphanumeric characters.'::TEXT;
            RETURN;
        END IF;

        -- Check if code already exists (use alias to avoid ambiguity with return column)
        IF EXISTS(SELECT 1 FROM public.bill_coupon_codes bc WHERE UPPER(bc.code) = v_code) THEN
            RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'This code is already taken'::TEXT;
            RETURN;
        END IF;
    ELSE
        -- Generate random code: REF + 8 random alphanumeric chars
        v_code := 'REF' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT || p_user_id::TEXT) FOR 8));

        -- Ensure uniqueness (use alias to avoid ambiguity with return column)
        WHILE EXISTS(SELECT 1 FROM public.bill_coupon_codes bc WHERE bc.code = v_code) LOOP
            v_code := 'REF' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT || CLOCK_TIMESTAMP()::TEXT) FOR 8));
        END LOOP;
    END IF;

    -- Create the coupon
    INSERT INTO public.bill_coupon_codes (
        code,
        coupon_type,
        discount_percent,
        max_uses,
        max_uses_per_user,
        is_active,
        owner_user_id,
        is_first_purchase_only,
        referrer_credit_percent,
        created_by,
        description
    ) VALUES (
        v_code,
        'percent_discount',
        p_discount_percent,
        NULL,  -- unlimited uses
        1,     -- but only once per user
        true,
        p_user_id,
        true,  -- User referral codes are always first-purchase-only
        p_referrer_credit_percent,
        p_user_id,
        'User referral code'
    )
    RETURNING id INTO v_new_coupon_id;

    RETURN QUERY SELECT true, v_new_coupon_id, v_code, 'Referral code created successfully'::TEXT;
END;
$_$;

-- ============================================================================
-- 5. deduct_user_credits - Deduct credits with ledger entry
-- ============================================================================

CREATE OR REPLACE FUNCTION public.deduct_user_credits(
  p_user_id uuid,
  p_credits_to_deduct integer,
  p_operation_type character varying
)
RETURNS TABLE(success boolean, credits_remaining integer, message character varying, ledger_id bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
  v_period_start DATE;
  v_ledger_id BIGINT;
BEGIN
  SELECT q.credits, q.period_start_date INTO v_current_credits, v_period_start
  FROM public.bill_quota_balances q
  WHERE q.user_id = p_user_id
    AND q.period_start_date <= CURRENT_DATE
    AND q.period_end_date > CURRENT_DATE
  LIMIT 1;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'No active quota found for user'::VARCHAR, NULL::BIGINT;
    RETURN;
  END IF;

  IF v_current_credits < p_credits_to_deduct THEN
    RETURN QUERY SELECT false, v_current_credits, 'Insufficient credits'::VARCHAR, NULL::BIGINT;
    RETURN;
  END IF;

  v_new_credits := v_current_credits - p_credits_to_deduct;

  UPDATE public.bill_quota_balances
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id AND period_start_date = v_period_start;

  INSERT INTO public.bill_credit_ledger (
    user_id, ledger_type, amount_change, balance_before, balance_after, reason
  ) VALUES (
    p_user_id, 'deduction', -p_credits_to_deduct, v_current_credits, v_new_credits, p_operation_type
  ) RETURNING id INTO v_ledger_id;

  RETURN QUERY SELECT true, v_new_credits, 'Credits deducted successfully'::VARCHAR, v_ledger_id;
END;
$$;

-- ============================================================================
-- 6. find_legal_records_by_email (varchar overload) - Legal records search
-- ============================================================================

-- Drop and recreate to fix return type
DROP FUNCTION IF EXISTS public.find_legal_records_by_email(character varying);

CREATE OR REPLACE FUNCTION public.find_legal_records_by_email(p_email character varying)
RETURNS TABLE(
  record_type character varying,
  record_id uuid,
  email character varying,
  record_timestamp timestamp with time zone,
  details jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    'tos_acceptance'::VARCHAR,
    t.id,
    t.email_at_acceptance,
    t.accepted_at,
    jsonb_build_object(
      'tos_version', t.tos_version,
      'ip_address', t.ip_address::TEXT,
      'acceptance_method', t.acceptance_method
    )
  FROM public.aud_tos_acceptances t
  WHERE LOWER(t.email_at_acceptance) = LOWER(p_email);

  RETURN QUERY
  SELECT
    'credit_purchase'::VARCHAR,
    cp.id,
    cp.email_at_purchase,
    cp.created_at,
    jsonb_build_object(
      'package_id', cp.package_id,
      'credits_purchased', cp.credits_purchased,
      'price_cents', cp.price_cents,
      'withdrawal_consent_given', cp.withdrawal_consent_given,
      'withdrawal_consent_timestamp', cp.withdrawal_consent_timestamp,
      'payment_status', cp.payment_status
    )
  FROM public.bill_credit_purchases cp
  WHERE LOWER(cp.email_at_purchase) = LOWER(p_email);
END;
$$;

-- ============================================================================
-- 7. get_current_quota - Get user's active quota
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_current_quota(p_user_id uuid)
RETURNS TABLE(
  quota_id uuid,
  user_id uuid,
  tier text,
  period_start_date date,
  period_end_date date,
  credits_total integer,
  credits_remaining integer,
  credits_used integer,
  display_name text,
  allowed_providers text[],
  monthly_price numeric,
  profit_margin numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.id as quota_id,
    uq.user_id,
    uq.tier,
    uq.period_start_date,
    uq.period_end_date,
    tc.monthly_credits_included as credits_total,
    uq.credits as credits_remaining,
    (tc.monthly_credits_included - uq.credits) as credits_used,
    tc.display_name,
    tc.allowed_providers,
    tc.monthly_price,
    tc.profit_margin
  FROM public.bill_quota_balances uq
  JOIN public.bill_tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$;

-- ============================================================================
-- 8. get_partner_statistics - Get partner stats (old version)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_partner_statistics(p_partner_id uuid)
RETURNS TABLE(
  total_referrals bigint,
  total_earned numeric,
  total_paid numeric,
  pending_balance numeric,
  pending_commissions bigint,
  approved_commissions bigint,
  active_coupons bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.bill_partner_commissions WHERE partner_id = p_partner_id) as total_referrals,
    rp.total_earned,
    rp.total_paid,
    rp.pending_balance,
    (SELECT COUNT(*) FROM public.bill_partner_commissions WHERE partner_id = p_partner_id AND status = 'pending') as pending_commissions,
    (SELECT COUNT(*) FROM public.bill_partner_commissions WHERE partner_id = p_partner_id AND status = 'approved') as approved_commissions,
    (SELECT COUNT(*) FROM public.bill_coupon_codes WHERE referrer_id = p_partner_id AND is_active = true) as active_coupons
  FROM public.bill_partner_accounts rp
  WHERE rp.id = p_partner_id;
END;
$$;

-- ============================================================================
-- 9. get_user_achievements - Get user's achievements with details
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_user_achievements(p_user_id uuid)
RETURNS TABLE(
  id uuid,
  achievement_id text,
  progress_current integer,
  progress_total integer,
  unlocked_at timestamp with time zone,
  reward_claimed boolean,
  name text,
  description text,
  category text,
  badge_icon text,
  credit_reward integer,
  requirement_type text,
  display_order integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    ua.id,
    ua.achievement_id,
    ua.progress_current,
    ua.progress_total,
    ua.unlocked_at,
    ua.reward_claimed,
    a.name,
    a.description,
    a.category,
    a.badge_icon,
    a.credit_reward,
    a.requirement_type,
    a.display_order
  FROM public.user_achievements ua
  JOIN public.cfg_achievements a ON ua.achievement_id = a.id
  WHERE ua.user_id = p_user_id
  ORDER BY a.category, a.display_order;
END;
$$;

-- ============================================================================
-- 10. get_user_credits_summary - Get credit summary for user
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_user_credits_summary(p_user_id uuid)
RETURNS TABLE(
  credits_remaining integer,
  credits_total integer,
  credits_used integer,
  tier text,
  period_end_date date
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.credits as credits_remaining,
    tc.monthly_credits_included as credits_total,
    (tc.monthly_credits_included - uq.credits) as credits_used,
    uq.tier,
    uq.period_end_date
  FROM public.bill_quota_balances uq
  JOIN public.bill_tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$;

-- ============================================================================
-- 11. initialize_achievements_for_all_users - Batch initialize achievements
-- ============================================================================

CREATE OR REPLACE FUNCTION public.initialize_achievements_for_all_users()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_count INTEGER := 0;
  v_user RECORD;
BEGIN
  FOR v_user IN
    SELECT p.id
    FROM public.user_profiles p
    WHERE NOT EXISTS (
      SELECT 1 FROM public.user_achievements ua WHERE ua.user_id = p.id
    )
  LOOP
    PERFORM public.initialize_achievements_for_user(v_user.id);
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ============================================================================
-- 12. initialize_achievements_for_user - Initialize achievements for one user
-- ============================================================================

CREATE OR REPLACE FUNCTION public.initialize_achievements_for_user(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  INSERT INTO public.user_achievements (user_id, achievement_id, progress_current, progress_total)
  SELECT
    p_user_id,
    a.id,
    0,
    a.requirement_value
  FROM public.cfg_achievements a
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- ============================================================================
-- 13. process_partner_payout - Process partner payout
-- ============================================================================

CREATE OR REPLACE FUNCTION public.process_partner_payout(
  p_partner_id uuid,
  p_payout_method text,
  p_payout_reference text,
  p_processed_by uuid,
  p_notes text DEFAULT NULL
)
RETURNS TABLE(success boolean, payout_id uuid, amount_cents integer, commissions_paid bigint, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_total_amount INT;
  v_payout_id UUID;
  v_commission_count BIGINT;
BEGIN
  -- Calculate total approved commissions
  SELECT COALESCE(SUM(commission_amount_cents), 0), COUNT(*)
  INTO v_total_amount, v_commission_count
  FROM public.bill_partner_commissions
  WHERE partner_id = p_partner_id AND status = 'approved';

  IF v_total_amount <= 0 THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 0::BIGINT, 'No approved commissions to pay'::TEXT;
    RETURN;
  END IF;

  -- Create payout record
  INSERT INTO public.bill_partner_payouts (
    partner_id,
    amount_cents,
    payout_method,
    payout_reference,
    status,
    processed_by,
    notes,
    processed_at
  ) VALUES (
    p_partner_id,
    v_total_amount,
    p_payout_method,
    p_payout_reference,
    'completed',
    p_processed_by,
    p_notes,
    NOW()
  ) RETURNING id INTO v_payout_id;

  -- Mark commissions as paid
  UPDATE public.bill_partner_commissions
  SET status = 'paid',
      payout_id = v_payout_id,
      paid_at = NOW(),
      updated_at = NOW()
  WHERE partner_id = p_partner_id AND status = 'approved';

  -- Update partner totals
  UPDATE public.bill_partner_accounts
  SET total_paid = total_paid + (v_total_amount / 100.0),
      updated_at = NOW()
  WHERE id = p_partner_id;

  RETURN QUERY SELECT true, v_payout_id, v_total_amount, v_commission_count,
    format('Payout of %s cents processed for %s commissions', v_total_amount, v_commission_count)::TEXT;
END;
$$;

-- ============================================================================
-- 14. process_user_referral_reward - Process user referral rewards
-- ============================================================================

CREATE OR REPLACE FUNCTION public.process_user_referral_reward(p_purchase_id uuid, p_coupon_id uuid)
RETURNS TABLE(success boolean, message text, credits_rewarded integer, referrer_user_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
    -- This will create the ledger entry and update user quota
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

    -- Record the reward
    INSERT INTO public.bill_referral_rewards (
        referrer_user_id,
        purchase_id,
        coupon_id,
        credits_earned,
        ledger_id
    ) VALUES (
        v_coupon.owner_user_id,
        p_purchase_id,
        p_coupon_id,
        v_credits_to_reward,
        v_ledger_id
    )
    RETURNING id INTO v_reward_id;

    RETURN QUERY SELECT true, 'Referral reward processed'::TEXT, v_credits_to_reward, v_coupon.owner_user_id;
END;
$$;

-- ============================================================================
-- 15. record_referral_commission - Record partner commission
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_referral_commission(p_purchase_id uuid, p_coupon_id uuid)
RETURNS TABLE(success boolean, commission_id uuid, commission_amount_cents integer, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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

  -- Record commission
  INSERT INTO public.bill_partner_commissions (
    partner_id,
    purchase_id,
    coupon_id,
    purchase_amount_cents,
    commission_percent,
    commission_amount_cents,
    status
  ) VALUES (
    v_partner.id,
    p_purchase_id,
    p_coupon_id,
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
$$;

-- ============================================================================
-- 16. record_tos_acceptance (varchar overload) - Record ToS acceptance
-- ============================================================================

-- Drop and recreate to fix table reference
DROP FUNCTION IF EXISTS public.record_tos_acceptance(uuid, character varying, character varying, inet, text, character varying);

CREATE OR REPLACE FUNCTION public.record_tos_acceptance(
  p_user_id uuid,
  p_email character varying,
  p_tos_version character varying,
  p_ip_address inet,
  p_user_agent text DEFAULT NULL,
  p_acceptance_method character varying DEFAULT 'checkbox'
)
RETURNS TABLE(success boolean, acceptance_id uuid, message character varying)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_acceptance_id UUID;
BEGIN
  SELECT id INTO v_acceptance_id
  FROM public.aud_tos_acceptances
  WHERE user_id = p_user_id AND tos_version = p_tos_version
  LIMIT 1;

  IF v_acceptance_id IS NOT NULL THEN
    RETURN QUERY SELECT true, v_acceptance_id, 'Already accepted this version'::VARCHAR;
    RETURN;
  END IF;

  INSERT INTO public.aud_tos_acceptances (
    user_id, email_at_acceptance, tos_version, ip_address, user_agent, acceptance_method
  ) VALUES (
    p_user_id, p_email, p_tos_version, p_ip_address, p_user_agent, p_acceptance_method
  ) RETURNING id INTO v_acceptance_id;

  RETURN QUERY SELECT true, v_acceptance_id, 'ToS acceptance recorded'::VARCHAR;
END;
$$;

-- ============================================================================
-- 17. update_achievement_progress - Update progress and unlock
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_achievement_progress(
  p_user_id uuid,
  p_requirement_type text,
  p_increment integer DEFAULT 1
)
RETURNS TABLE(achievement_id text, achievement_name text, badge_icon text, newly_unlocked boolean, credit_reward integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_achievement RECORD;
  v_user_achievement RECORD;
  v_newly_unlocked BOOLEAN;
  v_unlocked_count INTEGER;
BEGIN
  -- Get all achievements of this type that are not yet unlocked
  FOR v_achievement IN
    SELECT a.*, ua.progress_current, ua.unlocked_at
    FROM public.cfg_achievements a
    JOIN public.user_achievements ua ON a.id = ua.achievement_id
    WHERE a.requirement_type = p_requirement_type
      AND ua.user_id = p_user_id
      AND ua.unlocked_at IS NULL
  LOOP
    -- Update progress (use table alias to avoid ambiguity)
    UPDATE public.user_achievements ua_update
    SET
      progress_current = LEAST(ua_update.progress_current + p_increment, ua_update.progress_total),
      updated_at = NOW()
    WHERE ua_update.user_id = p_user_id AND ua_update.achievement_id = v_achievement.id
    RETURNING * INTO v_user_achievement;

    -- Check if newly unlocked
    v_newly_unlocked := v_user_achievement.progress_current >= v_user_achievement.progress_total;

    IF v_newly_unlocked THEN
      -- Mark as unlocked
      UPDATE public.user_achievements ua_unlock
      SET
        unlocked_at = NOW(),
        reward_claimed = TRUE,
        updated_at = NOW()
      WHERE ua_unlock.user_id = p_user_id AND ua_unlock.achievement_id = v_achievement.id;

      -- Add credit reward using existing function
      IF v_achievement.credit_reward > 0 THEN
        PERFORM public.add_credits_to_user(
          p_user_id,
          v_achievement.credit_reward,
          'achievement_reward',
          NULL,
          jsonb_build_object('achievement_id', v_achievement.id, 'achievement_name', v_achievement.name)
        );
      END IF;

      -- Return this unlocked achievement
      RETURN QUERY SELECT
        v_achievement.id,
        v_achievement.name,
        v_achievement.badge_icon,
        TRUE,
        v_achievement.credit_reward;

      -- Update meta achievement progress (achievement_count)
      IF p_requirement_type != 'achievement_count' THEN
        -- Count total unlocked achievements for this user
        SELECT COUNT(*) INTO v_unlocked_count
        FROM public.user_achievements ua_count
        WHERE ua_count.user_id = p_user_id AND ua_count.unlocked_at IS NOT NULL;

        -- Update achievement_count type achievements
        UPDATE public.user_achievements ua_meta
        SET
          progress_current = v_unlocked_count,
          updated_at = NOW()
        FROM public.cfg_achievements a
        WHERE ua_meta.achievement_id = a.id
          AND ua_meta.user_id = p_user_id
          AND a.requirement_type = 'achievement_count'
          AND ua_meta.unlocked_at IS NULL;

        -- Check for newly unlocked meta achievements
        FOR v_achievement IN
          SELECT a.*, ua_check.progress_current as new_progress
          FROM public.cfg_achievements a
          JOIN public.user_achievements ua_check ON a.id = ua_check.achievement_id
          WHERE a.requirement_type = 'achievement_count'
            AND ua_check.user_id = p_user_id
            AND ua_check.unlocked_at IS NULL
            AND ua_check.progress_current >= a.requirement_value
        LOOP
          -- Mark meta achievement as unlocked
          UPDATE public.user_achievements ua_meta_unlock
          SET
            unlocked_at = NOW(),
            reward_claimed = TRUE,
            updated_at = NOW()
          WHERE ua_meta_unlock.user_id = p_user_id AND ua_meta_unlock.achievement_id = v_achievement.id;

          -- Add credit reward for meta achievement
          IF v_achievement.credit_reward > 0 THEN
            PERFORM public.add_credits_to_user(
              p_user_id,
              v_achievement.credit_reward,
              'achievement_reward',
              NULL,
              jsonb_build_object('achievement_id', v_achievement.id, 'achievement_name', v_achievement.name)
            );
          END IF;

          -- Return meta achievement unlock
          RETURN QUERY SELECT
            v_achievement.id,
            v_achievement.name,
            v_achievement.badge_icon,
            TRUE,
            v_achievement.credit_reward;
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  RETURN;
END;
$$;

-- ============================================================================
-- 18. upgrade_user_tier_atomic - Upgrade user tier atomically
-- ============================================================================

CREATE OR REPLACE FUNCTION public.upgrade_user_tier_atomic(
  p_user_id uuid,
  p_new_tier character varying,
  p_credits_to_add integer
)
RETURNS TABLE(success boolean, message character varying, tier_updated character varying, credits_added integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_previous_tier VARCHAR;
BEGIN
  SELECT up.tier INTO v_previous_tier
  FROM public.user_profiles up
  WHERE up.id = p_user_id
  FOR UPDATE;

  IF v_previous_tier IS NULL THEN
    RETURN QUERY SELECT false, 'User profile not found'::VARCHAR, NULL::VARCHAR, 0;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.bill_quota_balances WHERE user_id = p_user_id
  ) THEN
    INSERT INTO public.bill_quota_balances (
      user_id, tier, credits, period_start_date, period_end_date, created_at, updated_at
    ) VALUES (
      p_user_id, p_new_tier, p_credits_to_add, CURRENT_DATE,
      CURRENT_DATE + INTERVAL '1 month', NOW(), NOW()
    );
  ELSE
    UPDATE public.bill_quota_balances
    SET credits = credits + p_credits_to_add, tier = p_new_tier, updated_at = NOW()
    WHERE user_id = p_user_id;
  END IF;

  UPDATE public.user_profiles
  SET tier = p_new_tier, updated_at = NOW()
  WHERE id = p_user_id;

  RETURN QUERY SELECT
    true,
    format('User upgraded from %s to %s with %s credits', COALESCE(v_previous_tier, 'unknown'), p_new_tier, p_credits_to_add)::VARCHAR,
    p_new_tier,
    p_credits_to_add;
END;
$$;

-- ============================================================================
-- MIGRATION COMPLETE - All 18 functions updated to use new table names
-- ============================================================================
