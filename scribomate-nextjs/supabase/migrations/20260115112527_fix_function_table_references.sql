-- ============================================================================
-- Migration: Fix function table references after domain renaming
-- Description: Update all functions that still use old table names
-- Date: 2026-01-15
-- Branch: refactor/table-domain-renaming
-- ============================================================================

-- DROP functions with changed return types first
DROP FUNCTION IF EXISTS public.validate_coupon(text, uuid);
DROP FUNCTION IF EXISTS public.find_legal_records_by_email(text);
DROP FUNCTION IF EXISTS public.get_partner_stats(uuid);
DROP FUNCTION IF EXISTS public.get_user_achievement_progress(uuid);
DROP FUNCTION IF EXISTS public.check_user_quota(uuid, integer);
DROP FUNCTION IF EXISTS public.create_user_referral_code(uuid, text);

-- Mapping:
-- auth_user_profiles -> user_profiles
-- auth_user_preferences -> user_preferences
-- auth_user_achievements -> user_achievements
-- auth_user_judy_interactions -> user_judy_interactions
-- auth_user_judy_rules_cache -> user_judy_rules_cache
-- bill_user_quotas -> bill_quota_balances
-- bill_coupons -> bill_coupon_codes
-- bill_referral_partners -> bill_partner_accounts
-- bill_commissions -> bill_partner_commissions
-- bill_payouts -> bill_partner_payouts
-- audit_tos_acceptances -> aud_tos_acceptances
-- audit_data_deletion_log -> aud_deletion_log
-- sys_export_jobs -> sys_jobs_export

-- ============================================================================
-- 1. handle_new_user - Creates profile on signup
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, tier)
  VALUES (NEW.id, NEW.email, 'registered');
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. handle_new_profile - Creates quota on profile creation
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_monthly_credits INT;
BEGIN
  SELECT monthly_credits_included INTO v_monthly_credits
  FROM public.bill_tier_configs
  WHERE tier = NEW.tier;

  INSERT INTO public.bill_quota_balances (user_id, tier, credits, created_at, updated_at)
  VALUES (NEW.id, NEW.tier, COALESCE(v_monthly_credits, 0), NOW(), NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    tier = EXCLUDED.tier,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. increment_judy_cache - Judy rule tracking
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_judy_cache(p_user_id uuid, p_rule_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.user_judy_rules_cache (user_id, rule_id, call_count, last_triggered_at)
  VALUES (p_user_id, p_rule_id, 1, NOW())
  ON CONFLICT (user_id, rule_id)
  DO UPDATE SET
    call_count = public.user_judy_rules_cache.call_count + 1,
    last_triggered_at = NOW();
END;
$$;

-- ============================================================================
-- 4. increment_user_credits - Add credits to user
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_user_credits(p_user_id uuid, p_credits_to_add integer)
RETURNS TABLE(success boolean, credits_remaining integer, message character varying)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
BEGIN
  SELECT q.credits INTO v_current_credits
  FROM public.bill_quota_balances q
  WHERE q.user_id = p_user_id
  ORDER BY q.updated_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'User quota not found'::varchar;
    RETURN;
  END IF;

  v_new_credits := v_current_credits + p_credits_to_add;

  UPDATE public.bill_quota_balances
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id;

  RETURN QUERY SELECT true, v_new_credits, 'Credits added successfully'::varchar;
END;
$$;

-- ============================================================================
-- 5. decrement_user_credits - Deduct credits from user
-- ============================================================================

CREATE OR REPLACE FUNCTION public.decrement_user_credits(p_user_id uuid, p_credits_to_deduct integer)
RETURNS TABLE(success boolean, credits_remaining integer, message character varying)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
BEGIN
  SELECT q.credits INTO v_current_credits
  FROM public.bill_quota_balances q
  WHERE q.user_id = p_user_id
  ORDER BY q.updated_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'User quota not found'::varchar;
    RETURN;
  END IF;

  IF v_current_credits < p_credits_to_deduct THEN
    RETURN QUERY SELECT false, v_current_credits, 'Insufficient credits'::varchar;
    RETURN;
  END IF;

  v_new_credits := v_current_credits - p_credits_to_deduct;

  UPDATE public.bill_quota_balances
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id;

  RETURN QUERY SELECT true, v_new_credits, 'Credits deducted successfully'::varchar;
END;
$$;

-- ============================================================================
-- 6. get_user_credits - Get current credit balance
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_user_credits(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_credits INT;
BEGIN
  SELECT q.credits INTO v_credits
  FROM public.bill_quota_balances q
  WHERE q.user_id = p_user_id
  ORDER BY q.updated_at DESC
  LIMIT 1;

  RETURN COALESCE(v_credits, 0);
END;
$$;

-- ============================================================================
-- 7. cleanup_expired_exports - Daily cleanup job
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_expired_exports()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM public.sys_jobs_export
  WHERE expires_at < NOW()
  AND status IN ('COMPLETED', 'ERROR');
END;
$$;

-- ============================================================================
-- 8. cleanup_old_deletion_logs - Cleanup old audit logs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_old_deletion_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM public.aud_deletion_log
  WHERE executed_at < NOW() - INTERVAL '3 years';
END;
$$;

-- ============================================================================
-- 9. cleanup_old_bill_usage_logs - 6 month retention
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_old_bill_usage_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_deleted_count INT;
BEGIN
  DELETE FROM public.bill_usage_logs
  WHERE created_at < NOW() - INTERVAL '6 months';

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  IF v_deleted_count > 0 THEN
    INSERT INTO public.aud_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('bill_usage_logs', 'automatic', v_deleted_count, 'Retention policy: 6 months (Art. 6 Abs. 1 lit. f DSGVO)');
  END IF;
END;
$$;

-- ============================================================================
-- 10. cleanup_tos_ip_addresses - GDPR IP cleanup after 6 months
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_tos_ip_addresses()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_updated_count INT;
BEGIN
  UPDATE public.aud_tos_acceptances
  SET ip_address = NULL, ip_deleted_at = NOW()
  WHERE ip_address IS NOT NULL
  AND accepted_at < NOW() - INTERVAL '6 months';

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  IF v_updated_count > 0 THEN
    INSERT INTO public.aud_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('aud_tos_acceptances', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;

-- ============================================================================
-- 11. cleanup_purchase_ip_addresses - GDPR IP cleanup for purchases
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_purchase_ip_addresses()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_updated_count INT;
BEGIN
  UPDATE public.bill_credit_purchases
  SET ip_address = NULL, ip_deleted_at = NOW()
  WHERE ip_address IS NOT NULL
  AND created_at < NOW() - INTERVAL '6 months'
  AND NOT legal_hold;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  IF v_updated_count > 0 THEN
    INSERT INTO public.aud_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('bill_credit_purchases', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;

-- ============================================================================
-- 12. record_tos_acceptance - Record ToS acceptance
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_tos_acceptance(
  p_user_id uuid,
  p_email text,
  p_tos_version text,
  p_ip_address inet,
  p_user_agent text DEFAULT NULL,
  p_acceptance_method text DEFAULT 'checkbox'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.aud_tos_acceptances (user_id, email_at_acceptance, tos_version, ip_address, user_agent, acceptance_method)
  VALUES (p_user_id, p_email, p_tos_version, p_ip_address, p_user_agent, p_acceptance_method)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ============================================================================
-- 13. find_legal_records_by_email - Find records for legal disputes
-- ============================================================================

CREATE OR REPLACE FUNCTION public.find_legal_records_by_email(p_email text)
RETURNS TABLE(
  record_type text,
  record_id uuid,
  email text,
  created_at timestamptz,
  details jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    'tos_acceptance'::text,
    t.id,
    t.email_at_acceptance,
    t.accepted_at,
    jsonb_build_object('tos_version', t.tos_version, 'acceptance_method', t.acceptance_method)
  FROM public.aud_tos_acceptances t
  WHERE LOWER(t.email_at_acceptance) = LOWER(p_email)

  UNION ALL

  SELECT
    'credit_purchase'::text,
    cp.id,
    cp.email_at_purchase,
    cp.created_at,
    jsonb_build_object('amount_cents', cp.amount_cents, 'credits_purchased', cp.credits_purchased, 'payment_status', cp.payment_status)
  FROM public.bill_credit_purchases cp
  WHERE LOWER(cp.email_at_purchase) = LOWER(p_email)

  ORDER BY created_at DESC;
END;
$$;

-- ============================================================================
-- 14. use_coupon - Apply coupon and track usage
-- ============================================================================

CREATE OR REPLACE FUNCTION public.use_coupon(
  p_coupon_id uuid,
  p_user_id uuid,
  p_purchase_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.bill_coupon_usages (coupon_id, user_id, purchase_id, used_at)
  VALUES (p_coupon_id, p_user_id, p_purchase_id, NOW());

  UPDATE public.bill_coupon_codes SET used_count = used_count + 1 WHERE id = p_coupon_id;

  RETURN true;
EXCEPTION
  WHEN unique_violation THEN
    RETURN false;
END;
$$;

-- ============================================================================
-- 15. validate_coupon - Check if coupon is valid
-- ============================================================================

CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_coupon_code text,
  p_user_id uuid DEFAULT NULL
)
RETURNS TABLE(
  valid boolean,
  coupon_id uuid,
  discount_percent numeric,
  credit_amount integer,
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
    RETURN QUERY SELECT false, NULL::uuid, NULL::numeric, NULL::integer, 'Coupon not found'::text;
    RETURN;
  END IF;

  IF NOT v_coupon.is_active THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::numeric, NULL::integer, 'Coupon is inactive'::text;
    RETURN;
  END IF;

  IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW() THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::numeric, NULL::integer, 'Coupon has expired'::text;
    RETURN;
  END IF;

  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RETURN QUERY SELECT false, v_coupon.id, NULL::numeric, NULL::integer, 'Coupon usage limit reached'::text;
    RETURN;
  END IF;

  IF p_user_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.bill_coupon_usages WHERE coupon_id = v_coupon.id AND user_id = p_user_id) THEN
      RETURN QUERY SELECT false, v_coupon.id, NULL::numeric, NULL::integer, 'Coupon already used by this user'::text;
      RETURN;
    END IF;
  END IF;

  RETURN QUERY SELECT true, v_coupon.id, v_coupon.discount_percent, v_coupon.credit_amount, 'Coupon is valid'::text;
END;
$$;

-- ============================================================================
-- 16. create_user_referral_code - Create referral code for user
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_user_referral_code(
  p_user_id uuid,
  p_base_code text DEFAULT NULL
)
RETURNS TABLE(
  success boolean,
  code text,
  message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_code TEXT;
  v_user_exists BOOLEAN;
  v_attempts INT := 0;
  v_max_attempts INT := 10;
BEGIN
  SELECT EXISTS(SELECT 1 FROM public.user_profiles WHERE id = p_user_id) INTO v_user_exists;
  IF NOT v_user_exists THEN
    RETURN QUERY SELECT false, NULL::text, 'User not found'::text;
    RETURN;
  END IF;

  IF p_base_code IS NOT NULL THEN
    v_code := UPPER(SUBSTRING(p_base_code FROM 1 FOR 20));
    IF EXISTS(SELECT 1 FROM public.bill_coupon_codes bc WHERE UPPER(bc.code) = v_code) THEN
      RETURN QUERY SELECT false, NULL::text, 'Code already exists'::text;
      RETURN;
    END IF;
  ELSE
    v_code := UPPER(SUBSTRING(MD5(p_user_id::text || NOW()::text) FROM 1 FOR 8));
    WHILE EXISTS(SELECT 1 FROM public.bill_coupon_codes bc WHERE bc.code = v_code) LOOP
      v_attempts := v_attempts + 1;
      IF v_attempts >= v_max_attempts THEN
        RETURN QUERY SELECT false, NULL::text, 'Could not generate unique code'::text;
        RETURN;
      END IF;
      v_code := UPPER(SUBSTRING(MD5(p_user_id::text || NOW()::text || v_attempts::text) FROM 1 FOR 8));
    END LOOP;
  END IF;

  INSERT INTO public.bill_coupon_codes (
    code, discount_percent, credit_amount, is_active, owner_user_id,
    is_first_purchase_only, referrer_credit_percent, created_at, updated_at
  ) VALUES (
    v_code, 15, NULL, true, p_user_id,
    true, 15, NOW(), NOW()
  );

  RETURN QUERY SELECT true, v_code, 'Referral code created successfully'::text;
END;
$$;

-- ============================================================================
-- 17. get_partner_stats - Get partner statistics
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_partner_stats(p_partner_id uuid)
RETURNS TABLE(
  partner_name text,
  total_earned numeric,
  total_paid numeric,
  pending_balance numeric,
  total_referrals bigint,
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
    rp.name,
    rp.total_earned,
    rp.total_paid,
    rp.pending_balance,
    (SELECT COUNT(*) FROM public.bill_partner_commissions WHERE partner_id = p_partner_id) as total_referrals,
    (SELECT COUNT(*) FROM public.bill_partner_commissions WHERE partner_id = p_partner_id AND status = 'pending') as pending_commissions,
    (SELECT COUNT(*) FROM public.bill_partner_commissions WHERE partner_id = p_partner_id AND status = 'approved') as approved_commissions,
    (SELECT COUNT(*) FROM public.bill_coupon_codes WHERE referrer_id = p_partner_id AND is_active = true) as active_coupons
  FROM public.bill_partner_accounts rp
  WHERE rp.id = p_partner_id;
END;
$$;

-- ============================================================================
-- 18. get_user_achievement_progress - Get achievement progress
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_user_achievement_progress(p_user_id uuid)
RETURNS TABLE(
  achievement_id text,
  achievement_name text,
  description text,
  category text,
  badge_icon text,
  credit_reward integer,
  requirement_type text,
  requirement_value integer,
  current_progress integer,
  is_unlocked boolean,
  unlocked_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    ca.id,
    ca.name,
    ca.description,
    ca.category,
    ca.badge_icon,
    ca.credit_reward,
    ca.requirement_type,
    ca.requirement_value,
    COALESCE(ua.progress, 0),
    ua.unlocked_at IS NOT NULL,
    ua.unlocked_at
  FROM public.cfg_achievements ca
  LEFT JOIN public.user_achievements ua ON ca.id = ua.achievement_id AND ua.user_id = p_user_id
  ORDER BY ca.display_order;
END;
$$;

-- ============================================================================
-- 19. check_user_quota - Check if user has sufficient credits
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_user_quota(p_user_id uuid, p_required_credits integer)
RETURNS TABLE(
  has_quota boolean,
  credits_remaining integer,
  message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_credits INT;
BEGIN
  SELECT q.credits INTO v_credits
  FROM public.bill_quota_balances q
  WHERE q.user_id = p_user_id
  ORDER BY q.updated_at DESC
  LIMIT 1;

  IF v_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'User quota not found'::text;
    RETURN;
  END IF;

  IF v_credits >= p_required_credits THEN
    RETURN QUERY SELECT true, v_credits, 'Sufficient credits'::text;
  ELSE
    RETURN QUERY SELECT false, v_credits, 'Insufficient credits'::text;
  END IF;
END;
$$;

-- ============================================================================
-- 20. initialize_user_achievements - Create achievement records for new user
-- ============================================================================

CREATE OR REPLACE FUNCTION public.initialize_user_achievements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.user_achievements (user_id, achievement_id, progress, created_at, updated_at)
  SELECT NEW.id, ca.id, 0, NOW(), NOW()
  FROM public.cfg_achievements ca
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

COMMENT ON FUNCTION public.handle_new_user() IS 'Creates user_profiles record on auth.users signup';
COMMENT ON FUNCTION public.handle_new_profile() IS 'Creates bill_quota_balances record on profile creation';
COMMENT ON FUNCTION public.increment_judy_cache(uuid, text) IS 'Atomically increments the call count for a Judy rule';
