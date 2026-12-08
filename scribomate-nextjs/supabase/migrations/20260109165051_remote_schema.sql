


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";






CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA "public";






CREATE OR REPLACE FUNCTION "public"."add_credits_to_user"("p_user_id" "uuid", "p_credits_amount" integer, "p_ledger_type" "text", "p_coupon_id" "uuid" DEFAULT NULL::"uuid", "p_metadata" "jsonb" DEFAULT '{}'::"jsonb") RETURNS TABLE("success" boolean, "message" character varying, "new_balance" integer, "ledger_id" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
  v_ledger_id BIGINT;
BEGIN
  SELECT COALESCE(q.credits, 0) INTO v_current_credits
  FROM public.bill_user_quotas q
  WHERE q.user_id = p_user_id
  LIMIT 1;

  v_new_credits := v_current_credits + p_credits_amount;

  UPDATE public.bill_user_quotas
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.bill_user_quotas (user_id, tier, credits, created_at, updated_at)
    VALUES (p_user_id, 'registered', v_new_credits, NOW(), NOW());
  END IF;

  INSERT INTO public.bill_credit_ledger (user_id, ledger_type, amount_change, balance_before, balance_after, reason, metadata)
  VALUES (p_user_id, p_ledger_type, p_credits_amount, v_current_credits, v_new_credits, p_ledger_type, p_metadata)
  RETURNING id INTO v_ledger_id;

  IF p_coupon_id IS NOT NULL THEN
    INSERT INTO public.bill_coupon_usages (coupon_id, user_id, ledger_id)
    VALUES (p_coupon_id, p_user_id, v_ledger_id)
    ON CONFLICT (coupon_id, user_id) DO UPDATE SET used_at = NOW();

    UPDATE public.bill_coupons SET used_count = used_count + 1 WHERE id = p_coupon_id;
  END IF;

  RETURN QUERY SELECT true, 'Credits added successfully'::VARCHAR, v_new_credits, v_ledger_id;
END;
$$;


ALTER FUNCTION "public"."add_credits_to_user"("p_user_id" "uuid", "p_credits_amount" integer, "p_ledger_type" "text", "p_coupon_id" "uuid", "p_metadata" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cleanup_expired_exports"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  -- Delete expired export jobs (older than expires_at)
  DELETE FROM public.sys_export_jobs
  WHERE expires_at < NOW()
  AND status IN ('COMPLETED', 'ERROR');

  -- Log cleanup action
  RAISE NOTICE 'Cleaned up expired export jobs at %', NOW();

  -- TODO: Delete associated files from Supabase Storage
  -- This requires additional implementation:
  -- 1. Extract file paths from file_url
  -- 2. Call Supabase Storage API to delete files
  -- 3. Handle errors if files already deleted

END;
$$;


ALTER FUNCTION "public"."cleanup_expired_exports"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."cleanup_expired_exports"() IS 'Daily cleanup job for expired sys_export_jobs records. Run via pg_cron or external scheduler.';



CREATE OR REPLACE FUNCTION "public"."cleanup_old_deletion_logs"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  DELETE FROM public.audit_data_deletion_log
  WHERE executed_at < NOW() - INTERVAL '3 years';
END;
$$;


ALTER FUNCTION "public"."cleanup_old_deletion_logs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cleanup_old_usage_logs"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    INSERT INTO public.audit_data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('bill_usage_logs', 'automatic', v_deleted_count, 'Retention policy: 6 months (Art. 6 Abs. 1 lit. f DSGVO)');
  END IF;
END;
$$;


ALTER FUNCTION "public"."cleanup_old_usage_logs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cleanup_purchase_ip_addresses"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_updated_count INT;
BEGIN
  WITH updated AS (
    UPDATE public.bill_credit_purchases
    SET ip_address = NULL, ip_deleted_at = NOW()
    WHERE created_at < NOW() - INTERVAL '6 months'
      AND ip_address IS NOT NULL
      AND ip_retention_extended = FALSE
    RETURNING *
  )
  SELECT COUNT(*) INTO v_updated_count FROM updated;

  IF v_updated_count > 0 THEN
    INSERT INTO public.audit_data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('bill_credit_purchases', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;


ALTER FUNCTION "public"."cleanup_purchase_ip_addresses"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cleanup_tos_ip_addresses"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_updated_count INT;
BEGIN
  WITH updated AS (
    UPDATE public.audit_tos_acceptances
    SET ip_address = NULL, ip_deleted_at = NOW()
    WHERE accepted_at < NOW() - INTERVAL '6 months'
      AND ip_address IS NOT NULL
    RETURNING *
  )
  SELECT COUNT(*) INTO v_updated_count FROM updated;

  IF v_updated_count > 0 THEN
    INSERT INTO public.audit_data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('audit_tos_acceptances', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;


ALTER FUNCTION "public"."cleanup_tos_ip_addresses"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_referral_coupon"("p_partner_id" "uuid", "p_coupon_code" "text", "p_discount_percent" numeric DEFAULT 10, "p_commission_percent" numeric DEFAULT NULL::numeric, "p_description" "text" DEFAULT NULL::"text") RETURNS TABLE("success" boolean, "coupon_id" "uuid", "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_partner RECORD;
  v_coupon_id UUID;
BEGIN
  -- Verify partner exists and is approved
  SELECT * INTO v_partner
  FROM public.bill_referral_partners
  WHERE id = p_partner_id AND status = 'approved';

  IF v_partner IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Partner not found or not approved'::TEXT;
    RETURN;
  END IF;

  -- Check if code already exists
  IF EXISTS (SELECT 1 FROM public.bill_coupons WHERE UPPER(code) = UPPER(p_coupon_code)) THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Coupon code already exists'::TEXT;
    RETURN;
  END IF;

  -- Create coupon
  INSERT INTO public.bill_coupons (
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


ALTER FUNCTION "public"."create_referral_coupon"("p_partner_id" "uuid", "p_coupon_code" "text", "p_discount_percent" numeric, "p_commission_percent" numeric, "p_description" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."deduct_user_credits"("p_user_id" "uuid", "p_credits_to_deduct" integer, "p_operation_type" character varying) RETURNS TABLE("success" boolean, "credits_remaining" integer, "message" character varying, "ledger_id" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
  v_period_start DATE;
  v_ledger_id BIGINT;
BEGIN
  SELECT q.credits, q.period_start_date INTO v_current_credits, v_period_start
  FROM public.bill_user_quotas q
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

  UPDATE public.bill_user_quotas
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


ALTER FUNCTION "public"."deduct_user_credits"("p_user_id" "uuid", "p_credits_to_deduct" integer, "p_operation_type" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."find_legal_records_by_email"("p_email" character varying) RETURNS TABLE("record_type" character varying, "record_id" "uuid", "email" character varying, "record_timestamp" timestamp with time zone, "details" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
  FROM public.audit_tos_acceptances t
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


ALTER FUNCTION "public"."find_legal_records_by_email"("p_email" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_current_quota"("p_user_id" "uuid") RETURNS TABLE("quota_id" "uuid", "user_id" "uuid", "tier" "text", "period_start_date" "date", "period_end_date" "date", "credits_total" integer, "credits_remaining" integer, "credits_used" integer, "display_name" "text", "allowed_providers" "text"[], "monthly_price" numeric, "profit_margin" numeric)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
  FROM public.bill_user_quotas uq
  JOIN public.bill_tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$;


ALTER FUNCTION "public"."get_current_quota"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_partner_statistics"("p_partner_id" "uuid") RETURNS TABLE("total_referrals" bigint, "total_earned" numeric, "total_paid" numeric, "pending_balance" numeric, "pending_commissions" bigint, "approved_commissions" bigint, "active_coupons" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.bill_commissions WHERE partner_id = p_partner_id) as total_referrals,
    rp.total_earned,
    rp.total_paid,
    rp.pending_balance,
    (SELECT COUNT(*) FROM public.bill_commissions WHERE partner_id = p_partner_id AND status = 'pending') as pending_commissions,
    (SELECT COUNT(*) FROM public.bill_commissions WHERE partner_id = p_partner_id AND status = 'approved') as approved_commissions,
    (SELECT COUNT(*) FROM public.bill_coupons WHERE referrer_id = p_partner_id AND is_active = true) as active_coupons
  FROM public.bill_referral_partners rp
  WHERE rp.id = p_partner_id;
END;
$$;


ALTER FUNCTION "public"."get_partner_statistics"("p_partner_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_achievements"("p_user_id" "uuid") RETURNS TABLE("id" "uuid", "achievement_id" "text", "progress_current" integer, "progress_total" integer, "unlocked_at" timestamp with time zone, "reward_claimed" boolean, "name" "text", "description" "text", "category" "text", "badge_icon" "text", "credit_reward" integer, "requirement_type" "text", "display_order" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
  FROM public.auth_user_achievements ua
  JOIN public.cfg_achievements a ON ua.achievement_id = a.id
  WHERE ua.user_id = p_user_id
  ORDER BY a.category, a.display_order;
END;
$$;


ALTER FUNCTION "public"."get_user_achievements"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_credits_summary"("p_user_id" "uuid") RETURNS TABLE("credits_remaining" integer, "credits_total" integer, "credits_used" integer, "tier" "text", "period_end_date" "date")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.credits as credits_remaining,
    tc.monthly_credits_included as credits_total,
    (tc.monthly_credits_included - uq.credits) as credits_used,
    uq.tier,
    uq.period_end_date
  FROM public.bill_user_quotas uq
  JOIN public.bill_tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$;


ALTER FUNCTION "public"."get_user_credits_summary"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_profile"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  tier_config RECORD;
BEGIN
  SELECT * INTO tier_config FROM public.bill_tier_configs WHERE tier = NEW.tier;

  IF tier_config IS NULL THEN
    RAISE EXCEPTION 'Tier configuration not found for tier: %', NEW.tier;
  END IF;

  INSERT INTO public.bill_user_quotas (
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
$$;


ALTER FUNCTION "public"."handle_new_profile"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  INSERT INTO public.auth_user_profiles (id, email, tier)
  VALUES (NEW.id, NEW.email, 'registered');
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."increment_judy_cache"("p_user_id" "uuid", "p_rule_id" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  INSERT INTO public.auth_user_judy_rules_cache (user_id, rule_id, call_count, last_triggered_at)
  VALUES (p_user_id, p_rule_id, 1, NOW())
  ON CONFLICT (user_id, rule_id)
  DO UPDATE SET
    call_count = public.auth_user_judy_rules_cache.call_count + 1,
    last_triggered_at = NOW();
END;
$$;


ALTER FUNCTION "public"."increment_judy_cache"("p_user_id" "uuid", "p_rule_id" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."increment_judy_cache"("p_user_id" "uuid", "p_rule_id" "text") IS 'Atomically increments the call count for a Judy rule';



CREATE OR REPLACE FUNCTION "public"."increment_user_credits"("p_user_id" "uuid", "p_credits_to_add" integer) RETURNS TABLE("success" boolean, "credits_remaining" integer, "message" character varying)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
BEGIN
  SELECT q.credits INTO v_current_credits
  FROM public.bill_user_quotas q
  WHERE q.user_id = p_user_id
  ORDER BY q.updated_at DESC
  LIMIT 1;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'No quota record found for user'::VARCHAR;
    RETURN;
  END IF;

  v_new_credits := v_current_credits + p_credits_to_add;

  UPDATE public.bill_user_quotas
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id
    AND id = (
      SELECT id FROM public.bill_user_quotas
      WHERE user_id = p_user_id
      ORDER BY updated_at DESC
      LIMIT 1
    );

  RETURN QUERY SELECT true, v_new_credits, 'Credits incremented successfully'::VARCHAR;
END;
$$;


ALTER FUNCTION "public"."increment_user_credits"("p_user_id" "uuid", "p_credits_to_add" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."initialize_achievements_for_all_users"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_count INTEGER := 0;
  v_user RECORD;
BEGIN
  FOR v_user IN
    SELECT p.id
    FROM public.auth_user_profiles p
    WHERE NOT EXISTS (
      SELECT 1 FROM public.auth_user_achievements ua WHERE ua.user_id = p.id
    )
  LOOP
    PERFORM public.initialize_achievements_for_user(v_user.id);
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."initialize_achievements_for_all_users"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."initialize_achievements_for_user"("p_user_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_count INTEGER;
BEGIN
  INSERT INTO public.auth_user_achievements (user_id, achievement_id, progress_current, progress_total)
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


ALTER FUNCTION "public"."initialize_achievements_for_user"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."initialize_user_achievements"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Insert progress rows for all achievements
  INSERT INTO public.auth_user_achievements (user_id, achievement_id, progress_current, progress_total)
  SELECT
    NEW.id,
    a.id,
    0,
    a.requirement_value
  FROM public.cfg_achievements a
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."initialize_user_achievements"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_subscription_upgrade"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF NEW.tier <> OLD.tier THEN
    INSERT INTO public.bill_subscription_history (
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
$$;


ALTER FUNCTION "public"."log_subscription_upgrade"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_usage_and_deduct_credits"("p_user_id" "uuid", "p_book_id" "uuid", "p_operation_type" character varying, "p_model_name" character varying, "p_input_tokens" integer, "p_output_tokens" integer, "p_cost_dollars" numeric, "p_provider" character varying DEFAULT 'unknown'::character varying, "p_endpoint" character varying DEFAULT '/api/unknown'::character varying) RETURNS TABLE("usage_log_id" "uuid", "success" boolean, "credits_deducted" integer, "credits_remaining" integer, "error_message" character varying)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_credits_to_deduct INT;
  v_log_id UUID;
  v_success BOOLEAN;
  v_remaining INT;
  v_message VARCHAR;
  v_ledger_id BIGINT;
BEGIN
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);

  SELECT d.success, d.credits_remaining, d.message, d.ledger_id
  INTO v_success, v_remaining, v_message, v_ledger_id
  FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type) d;

  INSERT INTO public.bill_usage_logs (
    user_id, book_id, provider, endpoint, operation_type, model_name,
    input_tokens, output_tokens, cost_dollars, credits_deducted,
    success, error_message, ledger_id
  ) VALUES (
    p_user_id, p_book_id, p_provider, p_endpoint, p_operation_type, p_model_name,
    p_input_tokens, p_output_tokens, p_cost_dollars,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    v_success,
    CASE WHEN NOT v_success THEN v_message ELSE NULL END,
    v_ledger_id
  ) RETURNING id INTO v_log_id;

  IF v_ledger_id IS NOT NULL THEN
    UPDATE public.bill_credit_ledger
    SET reference_type = 'usage_log_id', reference_id = v_log_id
    WHERE id = v_ledger_id;
  END IF;

  RETURN QUERY SELECT
    v_log_id, v_success,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    COALESCE(v_remaining, 0),
    CASE WHEN NOT v_success THEN v_message ELSE NULL END;
END;
$$;


ALTER FUNCTION "public"."log_usage_and_deduct_credits"("p_user_id" "uuid", "p_book_id" "uuid", "p_operation_type" character varying, "p_model_name" character varying, "p_input_tokens" integer, "p_output_tokens" integer, "p_cost_dollars" numeric, "p_provider" character varying, "p_endpoint" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_partner_payout"("p_partner_id" "uuid", "p_payout_method" "text", "p_payout_reference" "text", "p_processed_by" "uuid", "p_notes" "text" DEFAULT NULL::"text") RETURNS TABLE("success" boolean, "payout_id" "uuid", "amount_cents" integer, "commissions_paid" bigint, "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_total_amount INT;
  v_payout_id UUID;
  v_commission_count BIGINT;
BEGIN
  -- Calculate total approved commissions
  SELECT COALESCE(SUM(commission_amount_cents), 0), COUNT(*)
  INTO v_total_amount, v_commission_count
  FROM public.bill_commissions
  WHERE partner_id = p_partner_id AND status = 'approved';

  IF v_total_amount <= 0 THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 0::BIGINT, 'No approved commissions to pay'::TEXT;
    RETURN;
  END IF;

  -- Create payout record
  INSERT INTO public.bill_payouts (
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
  UPDATE public.bill_commissions
  SET status = 'paid',
      payout_id = v_payout_id,
      paid_at = NOW(),
      updated_at = NOW()
  WHERE partner_id = p_partner_id AND status = 'approved';

  -- Update partner totals
  UPDATE public.bill_referral_partners
  SET total_paid = total_paid + (v_total_amount / 100.0),
      updated_at = NOW()
  WHERE id = p_partner_id;

  RETURN QUERY SELECT true, v_payout_id, v_total_amount, v_commission_count,
    format('Payout of %s cents processed for %s commissions', v_total_amount, v_commission_count)::TEXT;
END;
$$;


ALTER FUNCTION "public"."process_partner_payout"("p_partner_id" "uuid", "p_payout_method" "text", "p_payout_reference" "text", "p_processed_by" "uuid", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_credit_purchase_with_consent"("p_user_id" "uuid", "p_email" character varying, "p_package_id" "text", "p_credits_purchased" integer, "p_price_cents" integer, "p_withdrawal_consent" boolean, "p_withdrawal_consent_timestamp" timestamp with time zone, "p_withdrawal_consent_text" "text", "p_payment_reference" character varying DEFAULT NULL::character varying, "p_payment_status" "text" DEFAULT 'pending'::"text", "p_coupon_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("success" boolean, "purchase_id" "uuid", "message" character varying)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_purchase_id UUID;
BEGIN
  IF p_payment_status = 'completed' AND NOT p_withdrawal_consent THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Withdrawal consent required for purchase'::VARCHAR;
    RETURN;
  END IF;

  INSERT INTO public.bill_credit_purchases (
    user_id, email_at_purchase, package_id, credits_purchased, price_cents,
    withdrawal_consent_given, withdrawal_consent_timestamp, withdrawal_consent_text,
    payment_reference, payment_status, coupon_id
  ) VALUES (
    p_user_id, p_email, p_package_id, p_credits_purchased, p_price_cents,
    p_withdrawal_consent, p_withdrawal_consent_timestamp, p_withdrawal_consent_text,
    p_payment_reference, p_payment_status, p_coupon_id
  ) RETURNING id INTO v_purchase_id;

  RETURN QUERY SELECT true, v_purchase_id, 'Purchase recorded'::VARCHAR;
END;
$$;


ALTER FUNCTION "public"."record_credit_purchase_with_consent"("p_user_id" "uuid", "p_email" character varying, "p_package_id" "text", "p_credits_purchased" integer, "p_price_cents" integer, "p_withdrawal_consent" boolean, "p_withdrawal_consent_timestamp" timestamp with time zone, "p_withdrawal_consent_text" "text", "p_payment_reference" character varying, "p_payment_status" "text", "p_coupon_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_referral_commission"("p_purchase_id" "uuid", "p_coupon_id" "uuid") RETURNS TABLE("success" boolean, "commission_id" "uuid", "commission_amount_cents" integer, "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
  FROM public.bill_coupons c
  WHERE c.id = p_coupon_id;

  -- No coupon or no referrer linked
  IF v_coupon IS NULL OR v_coupon.referrer_id IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'No referrer linked to coupon'::TEXT;
    RETURN;
  END IF;

  -- Get partner
  SELECT * INTO v_partner
  FROM public.bill_referral_partners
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
  IF EXISTS (SELECT 1 FROM public.bill_commissions WHERE purchase_id = p_purchase_id) THEN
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
  INSERT INTO public.bill_commissions (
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
  UPDATE public.bill_referral_partners
  SET total_earned = total_earned + (v_commission_amount / 100.0),
      updated_at = NOW()
  WHERE id = v_partner.id;

  RETURN QUERY SELECT true, v_commission_id, v_commission_amount,
    format('Commission of %s cents recorded for partner %s', v_commission_amount, v_partner.name)::TEXT;
END;
$$;


ALTER FUNCTION "public"."record_referral_commission"("p_purchase_id" "uuid", "p_coupon_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_tos_acceptance"("p_user_id" "uuid", "p_email" character varying, "p_tos_version" character varying, "p_ip_address" "inet", "p_user_agent" "text" DEFAULT NULL::"text", "p_acceptance_method" character varying DEFAULT 'checkbox'::character varying) RETURNS TABLE("success" boolean, "acceptance_id" "uuid", "message" character varying)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_acceptance_id UUID;
BEGIN
  SELECT id INTO v_acceptance_id
  FROM public.audit_tos_acceptances
  WHERE user_id = p_user_id AND tos_version = p_tos_version
  LIMIT 1;

  IF v_acceptance_id IS NOT NULL THEN
    RETURN QUERY SELECT true, v_acceptance_id, 'Already accepted this version'::VARCHAR;
    RETURN;
  END IF;

  INSERT INTO public.audit_tos_acceptances (
    user_id, email_at_acceptance, tos_version, ip_address, user_agent, acceptance_method
  ) VALUES (
    p_user_id, p_email, p_tos_version, p_ip_address, p_user_agent, p_acceptance_method
  ) RETURNING id INTO v_acceptance_id;

  RETURN QUERY SELECT true, v_acceptance_id, 'ToS acceptance recorded'::VARCHAR;
END;
$$;


ALTER FUNCTION "public"."record_tos_acceptance"("p_user_id" "uuid", "p_email" character varying, "p_tos_version" character varying, "p_ip_address" "inet", "p_user_agent" "text", "p_acceptance_method" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_quota_period_end_date"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF NEW.period_end_date IS NULL OR NEW.period_end_date <= NEW.period_start_date THEN
    NEW.period_end_date := NEW.period_start_date + INTERVAL '1 month';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_quota_period_end_date"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_achievement_progress"("p_user_id" "uuid", "p_requirement_type" "text", "p_increment" integer DEFAULT 1) RETURNS TABLE("achievement_id" "text", "achievement_name" "text", "badge_icon" "text", "newly_unlocked" boolean, "credit_reward" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    JOIN public.auth_user_achievements ua ON a.id = ua.achievement_id
    WHERE a.requirement_type = p_requirement_type
      AND ua.user_id = p_user_id
      AND ua.unlocked_at IS NULL
  LOOP
    -- Update progress (use table alias to avoid ambiguity)
    UPDATE public.auth_user_achievements ua_update
    SET
      progress_current = LEAST(ua_update.progress_current + p_increment, ua_update.progress_total),
      updated_at = NOW()
    WHERE ua_update.user_id = p_user_id AND ua_update.achievement_id = v_achievement.id
    RETURNING * INTO v_user_achievement;

    -- Check if newly unlocked
    v_newly_unlocked := v_user_achievement.progress_current >= v_user_achievement.progress_total;

    IF v_newly_unlocked THEN
      -- Mark as unlocked
      UPDATE public.auth_user_achievements ua_unlock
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
        FROM public.auth_user_achievements ua_count
        WHERE ua_count.user_id = p_user_id AND ua_count.unlocked_at IS NOT NULL;

        -- Update achievement_count type achievements
        UPDATE public.auth_user_achievements ua_meta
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
          JOIN public.auth_user_achievements ua_check ON a.id = ua_check.achievement_id
          WHERE a.requirement_type = 'achievement_count'
            AND ua_check.user_id = p_user_id
            AND ua_check.unlocked_at IS NULL
            AND ua_check.progress_current >= a.requirement_value
        LOOP
          -- Mark meta achievement as unlocked
          UPDATE public.auth_user_achievements ua_meta_unlock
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


ALTER FUNCTION "public"."update_achievement_progress"("p_user_id" "uuid", "p_requirement_type" "text", "p_increment" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_books_last_modified"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  -- Only update last_modified_at if actual content changed
  -- Skip update for administrative changes (is_active, version, device_id)
  IF (
    OLD.title IS DISTINCT FROM NEW.title OR
    OLD.book_data IS DISTINCT FROM NEW.book_data OR
    OLD.ui_state IS DISTINCT FROM NEW.ui_state OR
    OLD.world_id IS DISTINCT FROM NEW.world_id
  ) THEN
    NEW.last_modified_at = NOW();
  ELSE
    -- Preserve the old timestamp for admin-only changes
    NEW.last_modified_at = OLD.last_modified_at;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_books_last_modified"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."update_books_last_modified"() IS 'Content-aware trigger function for cnt_books.last_modified_at.
Only updates the timestamp when actual content changes (title, book_data, ui_state, world_id).
Administrative changes (is_active, version, device_id) preserve the existing timestamp.
This prevents all books from getting the same timestamp when switching active books.';



CREATE OR REPLACE FUNCTION "public"."update_cfg_story_spark_tags_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_cfg_story_spark_tags_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upgrade_user_tier_atomic"("p_user_id" "uuid", "p_new_tier" character varying, "p_credits_to_add" integer) RETURNS TABLE("success" boolean, "message" character varying, "tier_updated" character varying, "credits_added" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_previous_tier VARCHAR;
BEGIN
  SELECT up.tier INTO v_previous_tier
  FROM public.auth_user_profiles up
  WHERE up.id = p_user_id
  FOR UPDATE;

  IF v_previous_tier IS NULL THEN
    RETURN QUERY SELECT false, 'User profile not found'::VARCHAR, NULL::VARCHAR, 0;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.bill_user_quotas WHERE user_id = p_user_id
  ) THEN
    INSERT INTO public.bill_user_quotas (
      user_id, tier, credits, period_start_date, period_end_date, created_at, updated_at
    ) VALUES (
      p_user_id, p_new_tier, p_credits_to_add, CURRENT_DATE,
      CURRENT_DATE + INTERVAL '1 month', NOW(), NOW()
    );
  ELSE
    UPDATE public.bill_user_quotas
    SET credits = credits + p_credits_to_add, tier = p_new_tier, updated_at = NOW()
    WHERE user_id = p_user_id;
  END IF;

  UPDATE public.auth_user_profiles
  SET tier = p_new_tier, updated_at = NOW()
  WHERE id = p_user_id;

  RETURN QUERY SELECT
    true,
    format('User upgraded from %s to %s with %s credits', COALESCE(v_previous_tier, 'unknown'), p_new_tier, p_credits_to_add)::VARCHAR,
    p_new_tier,
    p_credits_to_add;
END;
$$;


ALTER FUNCTION "public"."upgrade_user_tier_atomic"("p_user_id" "uuid", "p_new_tier" character varying, "p_credits_to_add" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_coupon"("p_coupon_code" "text", "p_user_id" "uuid") RETURNS TABLE("valid" boolean, "message" character varying, "coupon_id" "uuid", "coupon_type" "text", "credits_amount" integer, "discount_percent" numeric, "applicable_packages" "text"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_coupon RECORD;
  v_already_used BOOLEAN;
BEGIN
  SELECT c.* INTO v_coupon
  FROM public.bill_coupons c
  WHERE UPPER(c.code) = UPPER(p_coupon_code)
  FOR UPDATE NOWAIT;

  IF v_coupon IS NULL THEN
    RETURN QUERY SELECT false, 'Coupon code not found'::VARCHAR, NULL::UUID, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF NOT v_coupon.is_active THEN
    RETURN QUERY SELECT false, 'Coupon is inactive'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF v_coupon.restricted_to_user_id IS NOT NULL AND v_coupon.restricted_to_user_id != p_user_id THEN
    RETURN QUERY SELECT false, 'This coupon is restricted to another user'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW() THEN
    RETURN QUERY SELECT false, 'Coupon has expired'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RETURN QUERY SELECT false, 'Coupon usage limit reached'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  -- Fixed: Use table alias 'cu' to disambiguate coupon_id and user_id columns
  SELECT EXISTS(
    SELECT 1 FROM public.bill_coupon_usages cu
    WHERE cu.coupon_id = v_coupon.id AND cu.user_id = p_user_id
  ) INTO v_already_used;

  IF v_already_used AND v_coupon.max_uses_per_user < 2 THEN
    RETURN QUERY SELECT false, 'You have already used this coupon'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  RETURN QUERY SELECT true, 'Coupon is valid'::VARCHAR, v_coupon.id, v_coupon.coupon_type,
    v_coupon.fixed_credits_amount, v_coupon.discount_percent, v_coupon.applicable_packages;
END;
$$;


ALTER FUNCTION "public"."validate_coupon"("p_coupon_code" "text", "p_user_id" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."audit_data_deletion_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "table_name" character varying(100) NOT NULL,
    "deletion_type" character varying(50) NOT NULL,
    "records_affected" integer NOT NULL,
    "deletion_reason" character varying(255),
    "executed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "metadata" "jsonb"
);


ALTER TABLE "public"."audit_data_deletion_log" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."audit_tos_acceptances" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "email_at_acceptance" character varying(255) NOT NULL,
    "tos_version" character varying(50) NOT NULL,
    "accepted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ip_address" "inet",
    "user_agent" "text",
    "acceptance_method" character varying(50) DEFAULT 'checkbox'::character varying,
    "ip_deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."audit_tos_acceptances" OWNER TO "postgres";


COMMENT ON TABLE "public"."audit_tos_acceptances" IS 'AGB acceptances - retained 8 years per § 147 AO. IP deleted after 6 months.';



COMMENT ON COLUMN "public"."audit_tos_acceptances"."email_at_acceptance" IS 'Email snapshot at acceptance time. Required for identification after user account deletion (GDPR Art. 17 Abs. 3).';



CREATE TABLE IF NOT EXISTS "public"."auth_user_achievements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "achievement_id" "text" NOT NULL,
    "progress_current" integer DEFAULT 0 NOT NULL,
    "progress_total" integer NOT NULL,
    "unlocked_at" timestamp with time zone,
    "reward_claimed" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."auth_user_achievements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."auth_user_judy_interactions" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "rule_id" "text" NOT NULL,
    "triggered_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "dismissed_at" timestamp with time zone,
    "action_taken" "text",
    "context" "jsonb" DEFAULT '{}'::"jsonb"
);


ALTER TABLE "public"."auth_user_judy_interactions" OWNER TO "postgres";


COMMENT ON TABLE "public"."auth_user_judy_interactions" IS 'Stores Judy assistant interaction history per user';



CREATE TABLE IF NOT EXISTS "public"."auth_user_judy_rules_cache" (
    "user_id" "uuid" NOT NULL,
    "rule_id" "text" NOT NULL,
    "call_count" integer DEFAULT 0 NOT NULL,
    "last_triggered_at" timestamp with time zone
);


ALTER TABLE "public"."auth_user_judy_rules_cache" OWNER TO "postgres";


COMMENT ON TABLE "public"."auth_user_judy_rules_cache" IS 'Caches rule trigger counts for frequency limiting';



CREATE TABLE IF NOT EXISTS "public"."auth_user_preferences" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "preference_type" "text" NOT NULL,
    "preference_key" "text" NOT NULL,
    "preference_value" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."auth_user_preferences" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."auth_user_profiles" (
    "id" "uuid" NOT NULL,
    "tier" "text" DEFAULT 'registered'::"text" NOT NULL,
    "email" "text",
    "display_name" "text",
    "avatar_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "role" "text" DEFAULT 'user'::"text" NOT NULL,
    CONSTRAINT "auth_user_profiles_role_check" CHECK (("role" = ANY (ARRAY['user'::"text", 'moderator'::"text", 'admin'::"text"])))
);


ALTER TABLE "public"."auth_user_profiles" OWNER TO "postgres";


COMMENT ON TABLE "public"."auth_user_profiles" IS 'User profiles extending Supabase auth.users. Account deletion is now REAL deletion via deleteUser() API - users CAN re-register with same email. Legal records (ToS, purchases) are anonymized (user_id=NULL) but retained for 8 years.';



COMMENT ON COLUMN "public"."auth_user_profiles"."role" IS 'User role for access control: user (default), moderator, admin';



CREATE TABLE IF NOT EXISTS "public"."bill_commissions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "partner_id" "uuid" NOT NULL,
    "purchase_id" "uuid" NOT NULL,
    "coupon_id" "uuid",
    "purchase_amount_cents" integer NOT NULL,
    "commission_percent" numeric(5,2) NOT NULL,
    "commission_amount_cents" integer NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "payout_id" "uuid",
    "paid_at" timestamp with time zone,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "bill_commissions_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text", 'paid'::"text"])))
);


ALTER TABLE "public"."bill_commissions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bill_coupon_usages" (
    "id" bigint NOT NULL,
    "coupon_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "purchase_id" "uuid",
    "ledger_id" bigint,
    "credits_applied" integer,
    "discount_applied_percent" numeric(5,2),
    "used_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."bill_coupon_usages" OWNER TO "postgres";


ALTER TABLE "public"."bill_coupon_usages" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."bill_coupon_usages_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."bill_coupons" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "coupon_type" "text" NOT NULL,
    "fixed_credits_amount" integer,
    "discount_percent" numeric(5,2),
    "max_uses" integer,
    "max_uses_per_user" integer DEFAULT 1,
    "used_count" integer DEFAULT 0,
    "applicable_packages" "text"[],
    "is_active" boolean DEFAULT true,
    "expires_at" timestamp with time zone,
    "restricted_to_user_id" "uuid",
    "created_by" "uuid",
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "referrer_id" "uuid",
    "commission_percent" numeric(5,2),
    CONSTRAINT "bill_coupons_commission_percent_check" CHECK ((("commission_percent" IS NULL) OR (("commission_percent" >= (0)::numeric) AND ("commission_percent" <= (50)::numeric)))),
    CONSTRAINT "valid_coupon_code" CHECK (("code" ~ '^[A-Z0-9]{4,20}$'::"text"))
);


ALTER TABLE "public"."bill_coupons" OWNER TO "postgres";


COMMENT ON COLUMN "public"."bill_coupons"."referrer_id" IS 'Links coupon to referral partner for commission tracking';



COMMENT ON COLUMN "public"."bill_coupons"."commission_percent" IS 'Override commission rate for this specific coupon (uses partner default if NULL)';



CREATE TABLE IF NOT EXISTS "public"."bill_credit_ledger" (
    "id" bigint NOT NULL,
    "user_id" "uuid",
    "ledger_type" "text" NOT NULL,
    "amount_change" integer NOT NULL,
    "balance_before" integer NOT NULL,
    "balance_after" integer NOT NULL,
    "reference_type" character varying(100),
    "reference_id" "uuid",
    "reason" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."bill_credit_ledger" OWNER TO "postgres";


ALTER TABLE "public"."bill_credit_ledger" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."bill_credit_ledger_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."bill_credit_purchases" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "email_at_purchase" character varying(255),
    "package_id" "text" NOT NULL,
    "credits_purchased" integer NOT NULL,
    "price_cents" integer NOT NULL,
    "discount_percent" numeric(5,2) DEFAULT 0,
    "display_savings_percent" numeric(5,2) DEFAULT 0,
    "coupon_id" "uuid",
    "coupon_code" character varying(50),
    "payment_reference" character varying(255),
    "payment_status" "text" DEFAULT 'completed'::"text",
    "ledger_id" bigint,
    "withdrawal_consent_given" boolean DEFAULT false NOT NULL,
    "withdrawal_consent_timestamp" timestamp with time zone,
    "withdrawal_consent_text" "text",
    "ip_address" "inet",
    "ip_retention_extended" boolean DEFAULT false,
    "ip_deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "withdrawal_consent_consistency" CHECK (((("withdrawal_consent_given" = true) AND ("withdrawal_consent_timestamp" IS NOT NULL)) OR ("withdrawal_consent_given" = false)))
);


ALTER TABLE "public"."bill_credit_purchases" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bill_referral_partners" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "default_commission_percent" numeric(5,2) DEFAULT 10.00 NOT NULL,
    "payout_method" "text" DEFAULT 'bank_transfer'::"text",
    "payout_details" "jsonb" DEFAULT '{}'::"jsonb",
    "total_earned" numeric(12,2) DEFAULT 0 NOT NULL,
    "total_paid" numeric(12,2) DEFAULT 0 NOT NULL,
    "pending_balance" numeric(12,2) GENERATED ALWAYS AS (("total_earned" - "total_paid")) STORED,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "approved_at" timestamp with time zone,
    "approved_by" "uuid",
    "ls_affiliate_id" "text",
    "ls_affiliate_token" "text",
    "ls_commission_percent" numeric(5,2),
    "ls_synced_at" timestamp with time zone,
    CONSTRAINT "bill_referral_partners_default_commission_percent_check" CHECK ((("default_commission_percent" >= (0)::numeric) AND ("default_commission_percent" <= (50)::numeric))),
    CONSTRAINT "bill_referral_partners_payout_method_check" CHECK (("payout_method" = ANY (ARRAY['bank_transfer'::"text", 'paypal'::"text", 'stripe_connect'::"text", 'lemon_squeezy'::"text"]))),
    CONSTRAINT "bill_referral_partners_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'suspended'::"text", 'terminated'::"text"])))
);


ALTER TABLE "public"."bill_referral_partners" OWNER TO "postgres";


COMMENT ON COLUMN "public"."bill_referral_partners"."ls_affiliate_id" IS 'Lemon Squeezy Affiliate ID (from affiliate_created webhook)';



COMMENT ON COLUMN "public"."bill_referral_partners"."ls_affiliate_token" IS 'Lemon Squeezy Affiliate Token (referral code, synced with coupon code)';



COMMENT ON COLUMN "public"."bill_referral_partners"."ls_commission_percent" IS 'Commission rate set in Lemon Squeezy (synced from internal rate)';



COMMENT ON COLUMN "public"."bill_referral_partners"."ls_synced_at" IS 'Last sync timestamp with Lemon Squeezy';



CREATE OR REPLACE VIEW "public"."bill_partner_dashboard" WITH ("security_invoker"='true') AS
 SELECT "id" AS "partner_id",
    "name",
    "email",
    "status",
    "default_commission_percent",
    "total_earned",
    "total_paid",
    "pending_balance",
    ( SELECT "count"(*) AS "count"
           FROM "public"."bill_coupons" "c"
          WHERE (("c"."referrer_id" = "rp"."id") AND ("c"."is_active" = true))) AS "active_coupons",
    ( SELECT "count"(*) AS "count"
           FROM "public"."bill_commissions" "cm"
          WHERE ("cm"."partner_id" = "rp"."id")) AS "total_conversions",
    ( SELECT "count"(*) AS "count"
           FROM "public"."bill_commissions" "cm"
          WHERE (("cm"."partner_id" = "rp"."id") AND ("cm"."status" = 'pending'::"text"))) AS "pending_commissions",
    "created_at"
   FROM "public"."bill_referral_partners" "rp";


ALTER VIEW "public"."bill_partner_dashboard" OWNER TO "postgres";


COMMENT ON VIEW "public"."bill_partner_dashboard" IS 'Partner dashboard summary - SECURITY INVOKER respects RLS';



CREATE TABLE IF NOT EXISTS "public"."bill_payouts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "partner_id" "uuid" NOT NULL,
    "amount_cents" integer NOT NULL,
    "currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "payout_method" "text" NOT NULL,
    "payout_reference" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "processed_by" "uuid",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "processed_at" timestamp with time zone,
    CONSTRAINT "bill_payouts_amount_cents_check" CHECK (("amount_cents" > 0)),
    CONSTRAINT "bill_payouts_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'completed'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."bill_payouts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bill_subscription_history" (
    "id" bigint NOT NULL,
    "user_id" "uuid",
    "previous_tier" character varying(50),
    "new_tier" character varying(50) NOT NULL,
    "credits_added" integer DEFAULT 0,
    "upgrade_reason" character varying(255),
    "payment_reference" character varying(255),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."bill_subscription_history" OWNER TO "postgres";


ALTER TABLE "public"."bill_subscription_history" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."bill_subscription_history_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."bill_tier_configs" (
    "tier" "text" NOT NULL,
    "display_name" "text" NOT NULL,
    "monthly_price" numeric(10,2) DEFAULT 0,
    "profit_margin" numeric(3,2) DEFAULT 0.00,
    "monthly_credits_included" integer DEFAULT 0,
    "allowed_providers" "text"[] DEFAULT ARRAY['ollama'::"text"] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."bill_tier_configs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bill_usage_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "book_id" "uuid",
    "provider" "text" NOT NULL,
    "endpoint" "text" NOT NULL,
    "operation_type" character varying(50) DEFAULT 'llm_call'::character varying,
    "model_name" character varying(255),
    "input_tokens" integer,
    "output_tokens" integer,
    "cost_dollars" numeric(15,6),
    "credits_deducted" integer DEFAULT 0,
    "duration_ms" integer,
    "success" boolean DEFAULT true NOT NULL,
    "error_message" "text",
    "meta" "jsonb" DEFAULT '{}'::"jsonb",
    "ledger_id" bigint,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."bill_usage_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cfg_model_configs" (
    "id" bigint NOT NULL,
    "model_name" character varying(255) NOT NULL,
    "provider" character varying(50) NOT NULL,
    "active" boolean DEFAULT true,
    "description" "text",
    "quality_score" integer DEFAULT 5,
    "speed_score" integer DEFAULT 5,
    "cost_score" integer DEFAULT 5,
    "model_family" character varying(100),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "properties" "jsonb" DEFAULT '{}'::"jsonb",
    "model_type" character varying(20) DEFAULT 'llm'::character varying NOT NULL,
    "capabilities" "jsonb" DEFAULT '{}'::"jsonb",
    CONSTRAINT "cfg_model_configs_cost_score_check" CHECK ((("cost_score" >= 1) AND ("cost_score" <= 10))),
    CONSTRAINT "cfg_model_configs_provider_check" CHECK ((("provider")::"text" = ANY ((ARRAY['anthropic'::character varying, 'google'::character varying, 'openai'::character varying, 'ollama'::character varying, 'requesty'::character varying, 'azure'::character varying, 'bedrock'::character varying, 'vertex'::character varying, 'elevenlabs'::character varying, 'playht'::character varying, 'stability'::character varying, 'midjourney'::character varying, 'replicate'::character varying, 'edenai'::character varying])::"text"[]))),
    CONSTRAINT "cfg_model_configs_quality_score_check" CHECK ((("quality_score" >= 1) AND ("quality_score" <= 10))),
    CONSTRAINT "cfg_model_configs_speed_score_check" CHECK ((("speed_score" >= 1) AND ("speed_score" <= 10))),
    CONSTRAINT "chk_model_type" CHECK ((("model_type")::"text" = ANY ((ARRAY['llm'::character varying, 'tts'::character varying, 't2image'::character varying, 'stt'::character varying, 'embedding'::character varying, 'i2image'::character varying])::"text"[])))
);


ALTER TABLE "public"."cfg_model_configs" OWNER TO "postgres";


COMMENT ON TABLE "public"."cfg_model_configs" IS 'Configuration for all AI models (LLM, TTS, T2Image, etc.). Generic columns only. All type-specific data (including pricing) is in capabilities JSONB.';



COMMENT ON COLUMN "public"."cfg_model_configs"."properties" IS 'UI/presentation properties: {reasoning (bool), badges (string[]), simpleMode ({order})}. NOT for technical capabilities.';



COMMENT ON COLUMN "public"."cfg_model_configs"."model_type" IS 'Model type: llm (text generation), tts (text-to-speech), t2image (text-to-image), stt (speech-to-text), embedding (vector embeddings), i2image (image-to-image)';



COMMENT ON COLUMN "public"."cfg_model_configs"."capabilities" IS 'Type-specific capabilities INCLUDING PRICING AND TEMPERATURE PRESETS.
LLM: {
  temperature: {default, min, max, presets: {balanced, creative, wild}},
  streaming, tools, vision,
  pricing: {inputPerMillion, outputPerMillion}
}.
TTS: {voices[], pricing: {perCharacter}}.
T2Image: {resolutions[], pricing: {perImage}}';



CREATE OR REPLACE VIEW "public"."bill_usage_logs_enriched" WITH ("security_invoker"='true') AS
 SELECT "l"."id",
    "l"."user_id",
    "l"."book_id",
    "l"."provider",
    "l"."endpoint",
    "l"."operation_type",
    "l"."model_name",
    "l"."input_tokens",
    "l"."output_tokens",
    "l"."cost_dollars",
    "l"."credits_deducted",
    "l"."duration_ms",
    "l"."success",
    "l"."error_message",
    "l"."meta",
    "l"."ledger_id",
    "l"."created_at",
    COALESCE("c"."model_family", "l"."operation_type") AS "model_family"
   FROM ("public"."bill_usage_logs" "l"
     LEFT JOIN "public"."cfg_model_configs" "c" ON ((("l"."model_name")::"text" = ("c"."model_name")::"text")));


ALTER VIEW "public"."bill_usage_logs_enriched" OWNER TO "postgres";


COMMENT ON VIEW "public"."bill_usage_logs_enriched" IS 'Enriched usage logs with model_family from cfg_model_configs. Falls back to operation_type for non-LLM operations. RLS inherited from bill_usage_logs.';



CREATE TABLE IF NOT EXISTS "public"."bill_user_quotas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "tier" "text" NOT NULL,
    "period_start_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "period_end_date" "date" DEFAULT ((CURRENT_DATE + '1 mon'::interval))::"date" NOT NULL,
    "credits" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."bill_user_quotas" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."bill_user_credit_summary" WITH ("security_invoker"='true') AS
 SELECT "up"."id" AS "user_id",
    "up"."tier",
    COALESCE("q"."credits", 0) AS "credits_remaining",
    "count"("cp"."id") FILTER (WHERE ("cp"."payment_status" = 'completed'::"text")) AS "packages_purchased",
    "sum"("cp"."credits_purchased") FILTER (WHERE ("cp"."payment_status" = 'completed'::"text")) AS "total_credits_purchased",
    "max"("cl"."created_at") AS "last_transaction"
   FROM ((("public"."auth_user_profiles" "up"
     LEFT JOIN "public"."bill_user_quotas" "q" ON (("up"."id" = "q"."user_id")))
     LEFT JOIN "public"."bill_credit_purchases" "cp" ON (("up"."id" = "cp"."user_id")))
     LEFT JOIN "public"."bill_credit_ledger" "cl" ON (("up"."id" = "cl"."user_id")))
  GROUP BY "up"."id", "up"."tier", "q"."credits";


ALTER VIEW "public"."bill_user_credit_summary" OWNER TO "postgres";


COMMENT ON VIEW "public"."bill_user_credit_summary" IS 'SECURITY INVOKER view - uses caller permissions, respects RLS on base tables';



CREATE TABLE IF NOT EXISTS "public"."cfg_achievements" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text" NOT NULL,
    "category" "text" NOT NULL,
    "badge_icon" "text" NOT NULL,
    "credit_reward" integer DEFAULT 0 NOT NULL,
    "requirement_type" "text" NOT NULL,
    "requirement_value" integer NOT NULL,
    "display_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cfg_achievements_category_check" CHECK (("category" = ANY (ARRAY['requests'::"text", 'sections'::"text", 'story_sparks'::"text", 'tts'::"text", 'whiteboard'::"text", 'meta'::"text"]))),
    CONSTRAINT "cfg_achievements_requirement_type_check" CHECK (("requirement_type" = ANY (ARRAY['request_count'::"text", 'section_count'::"text", 'story_spark_count'::"text", 'tts_export_count'::"text", 'whiteboard_session_count'::"text", 'achievement_count'::"text"])))
);


ALTER TABLE "public"."cfg_achievements" OWNER TO "postgres";


ALTER TABLE "public"."cfg_model_configs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."cfg_model_configs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."cfg_story_spark_tags" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "category" character varying(50) NOT NULL,
    "key" character varying(50) NOT NULL,
    "label_de" character varying(100) NOT NULL,
    "label_en" character varying(100) NOT NULL,
    "emoji" character varying(10),
    "sort_order" integer DEFAULT 0,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "cfg_story_spark_tags_category_check" CHECK ((("category")::"text" = ANY ((ARRAY['hero'::character varying, 'setting'::character varying, 'mood'::character varying, 'genre'::character varying])::"text"[])))
);


ALTER TABLE "public"."cfg_story_spark_tags" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cnt_book_entities" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "book_id" "uuid" NOT NULL,
    "entity_id" "uuid" NOT NULL,
    "role" "text",
    "overrides" "jsonb" DEFAULT '{}'::"jsonb",
    "notes" "text",
    "display_order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."cnt_book_entities" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cnt_book_sections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "book_id" "uuid" NOT NULL,
    "section_order" integer NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "beats" "jsonb" DEFAULT '[]'::"jsonb",
    "selected_beat" "jsonb",
    "drafts" "jsonb" DEFAULT '[]'::"jsonb",
    "selected_draft" "jsonb",
    "critique_categories" "jsonb" DEFAULT '[]'::"jsonb",
    "rewrite" "jsonb",
    "summary" "jsonb",
    "suggestions" "jsonb" DEFAULT '{}'::"jsonb",
    "pinned_items" "jsonb" DEFAULT '{}'::"jsonb",
    "current_step" "text" DEFAULT 'beats'::"text",
    "status" "text" DEFAULT 'draft'::"text",
    "embedding" "public"."vector"(1536),
    "embedding_updated_at" timestamp with time zone,
    "word_count" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "content_updated_at" timestamp with time zone,
    CONSTRAINT "cnt_book_sections_current_step_check" CHECK (("current_step" = ANY (ARRAY['beats'::"text", 'drafts'::"text", 'critique'::"text", 'rewrite'::"text", 'summary'::"text"]))),
    CONSTRAINT "cnt_book_sections_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'in_progress'::"text", 'finalized'::"text"])))
);


ALTER TABLE "public"."cnt_book_sections" OWNER TO "postgres";


COMMENT ON COLUMN "public"."cnt_book_sections"."content_updated_at" IS 'Timestamp of last content change (rewrite or selected_draft). Used for export outdated detection. Unlike updated_at, this only changes when exportable text content changes.';



CREATE TABLE IF NOT EXISTS "public"."cnt_books" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" DEFAULT 'Untitled Book'::"text" NOT NULL,
    "book_data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "ui_state" "jsonb" DEFAULT '{}'::"jsonb",
    "is_active" boolean DEFAULT false,
    "version" integer DEFAULT 1 NOT NULL,
    "device_id" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_modified_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "world_id" "uuid",
    "is_public" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."cnt_books" OWNER TO "postgres";


COMMENT ON COLUMN "public"."cnt_books"."is_public" IS 'When true, this book is visible on the marketing landing page (only admin/moderator can set)';



CREATE TABLE IF NOT EXISTS "public"."cnt_entities" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "world_id" "uuid" NOT NULL,
    "entity_type" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "embedding" "public"."vector"(1536),
    "embedding_updated_at" timestamp with time zone,
    "tags" "text"[] DEFAULT '{}'::"text"[],
    "display_order" integer DEFAULT 0,
    "is_template" boolean DEFAULT false,
    "template_source_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cnt_entities_entity_type_check" CHECK (("entity_type" = ANY (ARRAY['character'::"text", 'location'::"text", 'faction'::"text", 'item'::"text", 'lore_rule'::"text", 'event'::"text"])))
);


ALTER TABLE "public"."cnt_entities" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cnt_worlds" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" DEFAULT 'Untitled World'::"text" NOT NULL,
    "description" "text",
    "default_genre" "jsonb",
    "default_tone" "text",
    "cover_image_url" "text",
    "tags" "text"[] DEFAULT '{}'::"text"[],
    "embedding" "public"."vector"(1536),
    "embedding_updated_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cnt_worlds_default_tone_check" CHECK ((("default_tone" IS NULL) OR ("default_tone" = ANY (ARRAY['dark'::"text", 'light'::"text", 'humorous'::"text", 'dramatic'::"text", 'neutral'::"text"]))))
);


ALTER TABLE "public"."cnt_worlds" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sess_ai_assistant" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "session_id" "text" NOT NULL,
    "mode" "text" NOT NULL,
    "title" "text",
    "current_layer" integer DEFAULT 1,
    "interaction_mode" "text" DEFAULT 'AI_ASKS'::"text",
    "intent" "text",
    "intent_confidence" numeric(3,2) DEFAULT 0,
    "intent_evolution" "jsonb" DEFAULT '[]'::"jsonb",
    "gathered_context" "jsonb" DEFAULT '{}'::"jsonb",
    "context_completeness" numeric(3,2) DEFAULT 0,
    "question_iteration" integer DEFAULT 0,
    "conversation_history" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "initial_prompt" "text",
    "results" "jsonb" DEFAULT '{}'::"jsonb",
    "selected_pipelines" "jsonb" DEFAULT '[]'::"jsonb",
    "pipeline_recommendations" "jsonb" DEFAULT '[]'::"jsonb",
    "comparison_mode" "text" DEFAULT 'tabs'::"text",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_interaction_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "sess_ai_assistant_comparison_mode_check" CHECK (("comparison_mode" = ANY (ARRAY['tabs'::"text", 'side-by-side'::"text"]))),
    CONSTRAINT "sess_ai_assistant_current_layer_check" CHECK (("current_layer" = ANY (ARRAY[1, 2, 3]))),
    CONSTRAINT "sess_ai_assistant_interaction_mode_check" CHECK (("interaction_mode" = ANY (ARRAY['AI_ASKS'::"text", 'USER_ASKS'::"text"]))),
    CONSTRAINT "sess_ai_assistant_mode_check" CHECK (("mode" = ANY (ARRAY['single'::"text", 'multi-pipeline'::"text", 'super-pipeline'::"text"])))
);


ALTER TABLE "public"."sess_ai_assistant" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sess_story_spark_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "book_id" "uuid",
    "tags_hash" character varying(64) NOT NULL,
    "hero_tag" character varying(50) NOT NULL,
    "setting_tag" character varying(50) NOT NULL,
    "mood_tag" character varying(50) NOT NULL,
    "persona_name" character varying(100) NOT NULL,
    "conflict_type" "text",
    "emotional_core" "text",
    "narrative_opening" "text",
    "temporal_context" "text",
    "unexpected_element" "text",
    "locale" character varying(10) DEFAULT 'de'::character varying,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."sess_story_spark_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sess_whiteboard" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "book_id" "uuid",
    "session_id" "text" NOT NULL,
    "current_phase" "text" DEFAULT 'phase0'::"text" NOT NULL,
    "entry_strategy" "text",
    "user_type_detected" "text",
    "user_type_confidence" numeric(3,2) DEFAULT 0,
    "conversation_history" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "compressed_conversation" "jsonb",
    "readiness_score" numeric(3,2) DEFAULT 0,
    "tag_cloud" "jsonb" DEFAULT '[]'::"jsonb",
    "smart_options" "jsonb" DEFAULT '[]'::"jsonb",
    "extracted_prompts" "jsonb",
    "selected_model" "text",
    "context" "jsonb" DEFAULT '{}'::"jsonb",
    "decomposition_tags" "jsonb" DEFAULT '[]'::"jsonb",
    "selected_logline" "text",
    "selected_book_type" "text",
    "messages_since_topic_switch" integer DEFAULT 0,
    "is_complete" boolean DEFAULT false,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_saved_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "navigated_at" timestamp with time zone,
    "last_navigated_to" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "generated_content" "jsonb" DEFAULT '{}'::"jsonb",
    CONSTRAINT "sess_whiteboard_current_phase_check" CHECK (("current_phase" = ANY (ARRAY['phase0'::"text", 'phase1'::"text", 'phase2'::"text", 'complete'::"text"]))),
    CONSTRAINT "sess_whiteboard_entry_strategy_check" CHECK (("entry_strategy" = ANY (ARRAY['dialog'::"text", 'decomposition'::"text", 'wild_ideas'::"text"]))),
    CONSTRAINT "sess_whiteboard_user_type_detected_check" CHECK ((("user_type_detected" IS NULL) OR ("user_type_detected" = ANY (ARRAY['no_idea'::"text", 'vague_idea'::"text", 'clear_idea'::"text"]))))
);


ALTER TABLE "public"."sess_whiteboard" OWNER TO "postgres";


COMMENT ON COLUMN "public"."sess_whiteboard"."generated_content" IS 'Cached generated content (blurb, storyPreview) with dirty-check metadata';



CREATE TABLE IF NOT EXISTS "public"."sys_export_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "book_id" "uuid" NOT NULL,
    "export_type" "text" DEFAULT 'pdf'::"text" NOT NULL,
    "status" "text" DEFAULT 'PENDING'::"text" NOT NULL,
    "file_url" "text",
    "file_size_bytes" bigint,
    "error_message" "text",
    "processing_duration_ms" integer,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '180 days'::interval) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone,
    "started_at" timestamp with time zone,
    "section_id" "uuid",
    "audio_duration_ms" integer,
    "audio_format" "text",
    "tts_model" "text",
    "tts_voice" "text",
    "character_count" integer,
    "credits_deducted" integer DEFAULT 0,
    "cost_dollars" numeric(10,6) DEFAULT 0,
    CONSTRAINT "sys_export_jobs_export_type_check" CHECK (("export_type" = ANY (ARRAY['pdf'::"text", 'epub'::"text", 'docx'::"text", 'section-audio'::"text"]))),
    CONSTRAINT "sys_export_jobs_status_check" CHECK (("status" = ANY (ARRAY['PENDING'::"text", 'PROCESSING'::"text", 'COMPLETED'::"text", 'ERROR'::"text"])))
);


ALTER TABLE "public"."sys_export_jobs" OWNER TO "postgres";


COMMENT ON TABLE "public"."sys_export_jobs" IS 'Tracks asynchronous export jobs (PDF, EPUB, DOCX for books; audio for sections) with status updates and file URLs';



COMMENT ON COLUMN "public"."sys_export_jobs"."id" IS 'Unique job identifier';



COMMENT ON COLUMN "public"."sys_export_jobs"."user_id" IS 'User who initiated the export';



COMMENT ON COLUMN "public"."sys_export_jobs"."book_id" IS 'Book being exported';



COMMENT ON COLUMN "public"."sys_export_jobs"."export_type" IS 'Export format: pdf, epub, or docx';



COMMENT ON COLUMN "public"."sys_export_jobs"."status" IS 'Job status: PENDING → PROCESSING → COMPLETED | ERROR';



COMMENT ON COLUMN "public"."sys_export_jobs"."file_url" IS 'Signed URL to download the exported file (24-hour expiry)';



COMMENT ON COLUMN "public"."sys_export_jobs"."file_size_bytes" IS 'Size of the generated file in bytes';



COMMENT ON COLUMN "public"."sys_export_jobs"."error_message" IS 'Error details if status is ERROR';



COMMENT ON COLUMN "public"."sys_export_jobs"."processing_duration_ms" IS 'How long the export took to complete (in milliseconds)';



COMMENT ON COLUMN "public"."sys_export_jobs"."expires_at" IS 'When this job record and associated storage files should be deleted (default: 180 days / 6 months after creation)';



COMMENT ON COLUMN "public"."sys_export_jobs"."created_at" IS 'When the job was created';



COMMENT ON COLUMN "public"."sys_export_jobs"."completed_at" IS 'When the job finished (COMPLETED or ERROR)';



COMMENT ON COLUMN "public"."sys_export_jobs"."started_at" IS 'When the job started processing';



COMMENT ON COLUMN "public"."sys_export_jobs"."section_id" IS 'Section being exported (NULL for book-level exports like PDF, set for section-level exports like audio)';



COMMENT ON COLUMN "public"."sys_export_jobs"."audio_duration_ms" IS 'Duration of generated audio in milliseconds (only for audio exports)';



COMMENT ON COLUMN "public"."sys_export_jobs"."audio_format" IS 'Audio format: mp3, wav, etc. (only for audio exports)';



COMMENT ON COLUMN "public"."sys_export_jobs"."tts_model" IS 'TTS model used for audio generation, e.g., edenai/openai-tts';



COMMENT ON COLUMN "public"."sys_export_jobs"."tts_voice" IS 'Voice ID used for TTS, e.g., en-US-JennyNeural';



COMMENT ON COLUMN "public"."sys_export_jobs"."character_count" IS 'Number of characters processed (for billing/tracking)';



COMMENT ON COLUMN "public"."sys_export_jobs"."credits_deducted" IS 'Number of credits deducted for this export job (TTS, future: other billable exports)';



COMMENT ON COLUMN "public"."sys_export_jobs"."cost_dollars" IS 'Cost in USD for this export job (for billing audit trail)';



ALTER TABLE ONLY "public"."audit_data_deletion_log"
    ADD CONSTRAINT "audit_data_deletion_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."audit_tos_acceptances"
    ADD CONSTRAINT "audit_tos_acceptances_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."auth_user_achievements"
    ADD CONSTRAINT "auth_user_achievements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."auth_user_achievements"
    ADD CONSTRAINT "auth_user_achievements_user_id_achievement_id_key" UNIQUE ("user_id", "achievement_id");



ALTER TABLE ONLY "public"."auth_user_judy_interactions"
    ADD CONSTRAINT "auth_user_judy_interactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."auth_user_judy_rules_cache"
    ADD CONSTRAINT "auth_user_judy_rules_cache_pkey" PRIMARY KEY ("user_id", "rule_id");



ALTER TABLE ONLY "public"."auth_user_preferences"
    ADD CONSTRAINT "auth_user_preferences_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."auth_user_preferences"
    ADD CONSTRAINT "auth_user_preferences_user_id_preference_type_preference_ke_key" UNIQUE ("user_id", "preference_type", "preference_key");



ALTER TABLE ONLY "public"."auth_user_profiles"
    ADD CONSTRAINT "auth_user_profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_commissions"
    ADD CONSTRAINT "bill_commissions_partner_id_purchase_id_key" UNIQUE ("partner_id", "purchase_id");



ALTER TABLE ONLY "public"."bill_commissions"
    ADD CONSTRAINT "bill_commissions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_coupon_usages"
    ADD CONSTRAINT "bill_coupon_usages_coupon_id_user_id_key" UNIQUE ("coupon_id", "user_id");



ALTER TABLE ONLY "public"."bill_coupon_usages"
    ADD CONSTRAINT "bill_coupon_usages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_coupons"
    ADD CONSTRAINT "bill_coupons_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."bill_coupons"
    ADD CONSTRAINT "bill_coupons_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_credit_ledger"
    ADD CONSTRAINT "bill_credit_ledger_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_credit_purchases"
    ADD CONSTRAINT "bill_credit_purchases_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_payouts"
    ADD CONSTRAINT "bill_payouts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_referral_partners"
    ADD CONSTRAINT "bill_referral_partners_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."bill_referral_partners"
    ADD CONSTRAINT "bill_referral_partners_ls_affiliate_id_key" UNIQUE ("ls_affiliate_id");



ALTER TABLE ONLY "public"."bill_referral_partners"
    ADD CONSTRAINT "bill_referral_partners_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_subscription_history"
    ADD CONSTRAINT "bill_subscription_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_tier_configs"
    ADD CONSTRAINT "bill_tier_configs_pkey" PRIMARY KEY ("tier");



ALTER TABLE ONLY "public"."bill_usage_logs"
    ADD CONSTRAINT "bill_usage_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_user_quotas"
    ADD CONSTRAINT "bill_user_quotas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bill_user_quotas"
    ADD CONSTRAINT "bill_user_quotas_user_id_period_start_date_key" UNIQUE ("user_id", "period_start_date");



ALTER TABLE ONLY "public"."cfg_achievements"
    ADD CONSTRAINT "cfg_achievements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cfg_model_configs"
    ADD CONSTRAINT "cfg_model_configs_model_name_key" UNIQUE ("model_name");



ALTER TABLE ONLY "public"."cfg_model_configs"
    ADD CONSTRAINT "cfg_model_configs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cfg_story_spark_tags"
    ADD CONSTRAINT "cfg_story_spark_tags_category_key_key" UNIQUE ("category", "key");



ALTER TABLE ONLY "public"."cfg_story_spark_tags"
    ADD CONSTRAINT "cfg_story_spark_tags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cnt_book_entities"
    ADD CONSTRAINT "cnt_book_entities_book_id_entity_id_key" UNIQUE ("book_id", "entity_id");



ALTER TABLE ONLY "public"."cnt_book_entities"
    ADD CONSTRAINT "cnt_book_entities_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cnt_book_sections"
    ADD CONSTRAINT "cnt_book_sections_book_id_section_order_key" UNIQUE ("book_id", "section_order");



ALTER TABLE ONLY "public"."cnt_book_sections"
    ADD CONSTRAINT "cnt_book_sections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cnt_books"
    ADD CONSTRAINT "cnt_books_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cnt_entities"
    ADD CONSTRAINT "cnt_entities_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cnt_worlds"
    ADD CONSTRAINT "cnt_worlds_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sess_ai_assistant"
    ADD CONSTRAINT "sess_ai_assistant_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sess_ai_assistant"
    ADD CONSTRAINT "sess_ai_assistant_user_id_session_id_key" UNIQUE ("user_id", "session_id");



ALTER TABLE ONLY "public"."sess_story_spark_history"
    ADD CONSTRAINT "sess_story_spark_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sess_whiteboard"
    ADD CONSTRAINT "sess_whiteboard_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sess_whiteboard"
    ADD CONSTRAINT "sess_whiteboard_user_id_session_id_key" UNIQUE ("user_id", "session_id");



ALTER TABLE ONLY "public"."sys_export_jobs"
    ADD CONSTRAINT "sys_export_jobs_pkey" PRIMARY KEY ("id");



CREATE INDEX "idx_audit_deletion_log_executed_at" ON "public"."audit_data_deletion_log" USING "btree" ("executed_at");



CREATE INDEX "idx_audit_deletion_log_table" ON "public"."audit_data_deletion_log" USING "btree" ("table_name");



CREATE INDEX "idx_audit_tos_accepted_at" ON "public"."audit_tos_acceptances" USING "btree" ("accepted_at");



CREATE INDEX "idx_audit_tos_email" ON "public"."audit_tos_acceptances" USING "btree" ("email_at_acceptance");



CREATE INDEX "idx_audit_tos_email_ci" ON "public"."audit_tos_acceptances" USING "btree" ("lower"(("email_at_acceptance")::"text"));



CREATE INDEX "idx_audit_tos_user_id" ON "public"."audit_tos_acceptances" USING "btree" ("user_id");



CREATE INDEX "idx_auth_user_achievements_unlocked" ON "public"."auth_user_achievements" USING "btree" ("unlocked_at") WHERE ("unlocked_at" IS NOT NULL);



CREATE INDEX "idx_auth_user_achievements_user_id" ON "public"."auth_user_achievements" USING "btree" ("user_id");



CREATE INDEX "idx_auth_user_preferences_user_type" ON "public"."auth_user_preferences" USING "btree" ("user_id", "preference_type");



CREATE INDEX "idx_auth_user_profiles_role" ON "public"."auth_user_profiles" USING "btree" ("role") WHERE ("role" <> 'user'::"text");



CREATE INDEX "idx_bill_commissions_partner_id" ON "public"."bill_commissions" USING "btree" ("partner_id");



CREATE INDEX "idx_bill_commissions_pending" ON "public"."bill_commissions" USING "btree" ("partner_id", "status") WHERE ("status" = ANY (ARRAY['pending'::"text", 'approved'::"text"]));



CREATE INDEX "idx_bill_commissions_purchase_id" ON "public"."bill_commissions" USING "btree" ("purchase_id");



CREATE INDEX "idx_bill_commissions_status" ON "public"."bill_commissions" USING "btree" ("status");



CREATE INDEX "idx_bill_coupons_code" ON "public"."bill_coupons" USING "btree" ("code");



CREATE INDEX "idx_bill_coupons_referrer_id" ON "public"."bill_coupons" USING "btree" ("referrer_id") WHERE ("referrer_id" IS NOT NULL);



CREATE INDEX "idx_bill_credit_ledger_created_at" ON "public"."bill_credit_ledger" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_bill_credit_ledger_user_id" ON "public"."bill_credit_ledger" USING "btree" ("user_id");



CREATE INDEX "idx_bill_credit_purchases_email" ON "public"."bill_credit_purchases" USING "btree" ("email_at_purchase");



CREATE INDEX "idx_bill_credit_purchases_email_ci" ON "public"."bill_credit_purchases" USING "btree" ("lower"(("email_at_purchase")::"text"));



CREATE INDEX "idx_bill_credit_purchases_user_id" ON "public"."bill_credit_purchases" USING "btree" ("user_id");



CREATE INDEX "idx_bill_payouts_partner_id" ON "public"."bill_payouts" USING "btree" ("partner_id");



CREATE INDEX "idx_bill_payouts_status" ON "public"."bill_payouts" USING "btree" ("status");



CREATE INDEX "idx_bill_referral_partners_email" ON "public"."bill_referral_partners" USING "btree" ("email");



CREATE INDEX "idx_bill_referral_partners_ls_affiliate_id" ON "public"."bill_referral_partners" USING "btree" ("ls_affiliate_id") WHERE ("ls_affiliate_id" IS NOT NULL);



CREATE INDEX "idx_bill_referral_partners_status" ON "public"."bill_referral_partners" USING "btree" ("status") WHERE ("status" = 'approved'::"text");



CREATE INDEX "idx_bill_referral_partners_user_id" ON "public"."bill_referral_partners" USING "btree" ("user_id");



CREATE INDEX "idx_bill_subscription_history_created_at" ON "public"."bill_subscription_history" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_bill_subscription_history_user_id" ON "public"."bill_subscription_history" USING "btree" ("user_id");



CREATE INDEX "idx_bill_usage_logs_book_id" ON "public"."bill_usage_logs" USING "btree" ("book_id") WHERE ("book_id" IS NOT NULL);



CREATE INDEX "idx_bill_usage_logs_ledger_id" ON "public"."bill_usage_logs" USING "btree" ("ledger_id");



CREATE INDEX "idx_bill_usage_logs_model_name" ON "public"."bill_usage_logs" USING "btree" ("model_name", "created_at" DESC);



CREATE INDEX "idx_bill_usage_logs_operation_type" ON "public"."bill_usage_logs" USING "btree" ("operation_type", "created_at" DESC);



CREATE INDEX "idx_bill_usage_logs_user_timestamp" ON "public"."bill_usage_logs" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_bill_user_quotas_period_end" ON "public"."bill_user_quotas" USING "btree" ("user_id", "period_end_date");



CREATE INDEX "idx_bill_user_quotas_user_period" ON "public"."bill_user_quotas" USING "btree" ("user_id", "period_start_date");



CREATE INDEX "idx_cfg_model_configs_family" ON "public"."cfg_model_configs" USING "btree" ("model_family") WHERE ("active" = true);



CREATE INDEX "idx_cfg_model_configs_model_name" ON "public"."cfg_model_configs" USING "btree" ("model_name") WHERE ("active" = true);



CREATE INDEX "idx_cfg_model_configs_provider" ON "public"."cfg_model_configs" USING "btree" ("provider") WHERE ("active" = true);



CREATE INDEX "idx_cfg_model_configs_tts_active" ON "public"."cfg_model_configs" USING "btree" ("model_type", "active") WHERE ((("model_type")::"text" = 'tts'::"text") AND ("active" = true));



CREATE INDEX "idx_cfg_model_configs_type" ON "public"."cfg_model_configs" USING "btree" ("model_type") WHERE ("active" = true);



CREATE INDEX "idx_cfg_story_spark_tags_active" ON "public"."cfg_story_spark_tags" USING "btree" ("category", "sort_order") WHERE ("is_active" = true);



CREATE INDEX "idx_cnt_book_entities_book_id" ON "public"."cnt_book_entities" USING "btree" ("book_id");



CREATE INDEX "idx_cnt_book_entities_entity_id" ON "public"."cnt_book_entities" USING "btree" ("entity_id");



CREATE INDEX "idx_cnt_book_sections_book_id" ON "public"."cnt_book_sections" USING "btree" ("book_id");



CREATE INDEX "idx_cnt_book_sections_content_updated_at" ON "public"."cnt_book_sections" USING "btree" ("book_id", "content_updated_at");



CREATE INDEX "idx_cnt_book_sections_order" ON "public"."cnt_book_sections" USING "btree" ("book_id", "section_order");



CREATE INDEX "idx_cnt_book_sections_status" ON "public"."cnt_book_sections" USING "btree" ("book_id", "status");



CREATE INDEX "idx_cnt_books_is_public" ON "public"."cnt_books" USING "btree" ("is_public") WHERE ("is_public" = true);



CREATE INDEX "idx_cnt_books_user_active" ON "public"."cnt_books" USING "btree" ("user_id", "is_active") WHERE ("is_active" = true);



CREATE INDEX "idx_cnt_books_user_id" ON "public"."cnt_books" USING "btree" ("user_id");



CREATE INDEX "idx_cnt_books_world_id" ON "public"."cnt_books" USING "btree" ("world_id");



CREATE INDEX "idx_cnt_entities_name" ON "public"."cnt_entities" USING "btree" ("world_id", "name");



CREATE INDEX "idx_cnt_entities_type" ON "public"."cnt_entities" USING "btree" ("world_id", "entity_type");



CREATE INDEX "idx_cnt_entities_user_id" ON "public"."cnt_entities" USING "btree" ("user_id");



CREATE INDEX "idx_cnt_entities_world_id" ON "public"."cnt_entities" USING "btree" ("world_id");



CREATE INDEX "idx_cnt_worlds_created_at" ON "public"."cnt_worlds" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_cnt_worlds_user_id" ON "public"."cnt_worlds" USING "btree" ("user_id");



CREATE INDEX "idx_judy_cache_user_id" ON "public"."auth_user_judy_rules_cache" USING "btree" ("user_id");



CREATE INDEX "idx_judy_interactions_rule_id" ON "public"."auth_user_judy_interactions" USING "btree" ("rule_id");



CREATE INDEX "idx_judy_interactions_triggered_at" ON "public"."auth_user_judy_interactions" USING "btree" ("triggered_at" DESC);



CREATE INDEX "idx_judy_interactions_user_id" ON "public"."auth_user_judy_interactions" USING "btree" ("user_id");



CREATE UNIQUE INDEX "idx_one_active_book_per_user" ON "public"."cnt_books" USING "btree" ("user_id") WHERE ("is_active" = true);



CREATE INDEX "idx_sess_ai_assistant_active" ON "public"."sess_ai_assistant" USING "btree" ("user_id", "is_active") WHERE ("is_active" = true);



CREATE INDEX "idx_sess_ai_assistant_mode" ON "public"."sess_ai_assistant" USING "btree" ("user_id", "mode");



CREATE INDEX "idx_sess_ai_assistant_recent" ON "public"."sess_ai_assistant" USING "btree" ("user_id", "last_interaction_at" DESC);



CREATE INDEX "idx_sess_ai_assistant_user_id" ON "public"."sess_ai_assistant" USING "btree" ("user_id");



CREATE INDEX "idx_sess_story_spark_history_user" ON "public"."sess_story_spark_history" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_sess_story_spark_history_user_tags" ON "public"."sess_story_spark_history" USING "btree" ("user_id", "tags_hash");



CREATE INDEX "idx_sess_whiteboard_active" ON "public"."sess_whiteboard" USING "btree" ("user_id", "is_complete") WHERE ("is_complete" = false);



CREATE INDEX "idx_sess_whiteboard_book_id" ON "public"."sess_whiteboard" USING "btree" ("book_id") WHERE ("book_id" IS NOT NULL);



CREATE INDEX "idx_sess_whiteboard_user_id" ON "public"."sess_whiteboard" USING "btree" ("user_id");



CREATE INDEX "idx_sys_export_jobs_book_id" ON "public"."sys_export_jobs" USING "btree" ("book_id");



CREATE INDEX "idx_sys_export_jobs_created_at" ON "public"."sys_export_jobs" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_sys_export_jobs_expires_at" ON "public"."sys_export_jobs" USING "btree" ("expires_at") WHERE ("status" = ANY (ARRAY['COMPLETED'::"text", 'ERROR'::"text"]));



CREATE INDEX "idx_sys_export_jobs_section_audio_history" ON "public"."sys_export_jobs" USING "btree" ("book_id", "section_id", "export_type", "completed_at" DESC) WHERE (("export_type" = 'section-audio'::"text") AND ("status" = 'COMPLETED'::"text"));



CREATE INDEX "idx_sys_export_jobs_section_id" ON "public"."sys_export_jobs" USING "btree" ("section_id") WHERE ("section_id" IS NOT NULL);



CREATE INDEX "idx_sys_export_jobs_status" ON "public"."sys_export_jobs" USING "btree" ("status") WHERE ("status" = ANY (ARRAY['PENDING'::"text", 'PROCESSING'::"text"]));



CREATE INDEX "idx_sys_export_jobs_user_id" ON "public"."sys_export_jobs" USING "btree" ("user_id");



CREATE UNIQUE INDEX "unique_active_export_job" ON "public"."sys_export_jobs" USING "btree" ("user_id", "book_id", COALESCE("section_id", '00000000-0000-0000-0000-000000000000'::"uuid"), "export_type") WHERE ("status" = ANY (ARRAY['PENDING'::"text", 'PROCESSING'::"text"]));



CREATE OR REPLACE TRIGGER "cfg_story_spark_tags_updated_at" BEFORE UPDATE ON "public"."cfg_story_spark_tags" FOR EACH ROW EXECUTE FUNCTION "public"."update_cfg_story_spark_tags_updated_at"();



CREATE OR REPLACE TRIGGER "on_profile_created" AFTER INSERT ON "public"."auth_user_profiles" FOR EACH ROW EXECUTE FUNCTION "public"."handle_new_profile"();



CREATE OR REPLACE TRIGGER "on_profile_created_init_achievements" AFTER INSERT ON "public"."auth_user_profiles" FOR EACH ROW EXECUTE FUNCTION "public"."initialize_user_achievements"();



CREATE OR REPLACE TRIGGER "tr_log_subscription_upgrade" AFTER UPDATE OF "tier" ON "public"."auth_user_profiles" FOR EACH ROW EXECUTE FUNCTION "public"."log_subscription_upgrade"();



CREATE OR REPLACE TRIGGER "trg_set_quota_period_end_date" BEFORE INSERT OR UPDATE ON "public"."bill_user_quotas" FOR EACH ROW EXECUTE FUNCTION "public"."set_quota_period_end_date"();



CREATE OR REPLACE TRIGGER "update_auth_user_achievements_timestamp" BEFORE UPDATE ON "public"."auth_user_achievements" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_auth_user_preferences_timestamp" BEFORE UPDATE ON "public"."auth_user_preferences" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_auth_user_profiles_timestamp" BEFORE UPDATE ON "public"."auth_user_profiles" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_bill_commissions_timestamp" BEFORE UPDATE ON "public"."bill_commissions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_bill_referral_partners_timestamp" BEFORE UPDATE ON "public"."bill_referral_partners" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_bill_tier_configs_timestamp" BEFORE UPDATE ON "public"."bill_tier_configs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_bill_user_quotas_timestamp" BEFORE UPDATE ON "public"."bill_user_quotas" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_cfg_model_configs_timestamp" BEFORE UPDATE ON "public"."cfg_model_configs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_cnt_book_sections_timestamp" BEFORE UPDATE ON "public"."cnt_book_sections" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_cnt_books_timestamp" BEFORE UPDATE ON "public"."cnt_books" FOR EACH ROW EXECUTE FUNCTION "public"."update_books_last_modified"();



CREATE OR REPLACE TRIGGER "update_cnt_entities_timestamp" BEFORE UPDATE ON "public"."cnt_entities" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_cnt_worlds_timestamp" BEFORE UPDATE ON "public"."cnt_worlds" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_sess_ai_assistant_timestamp" BEFORE UPDATE ON "public"."sess_ai_assistant" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_sess_whiteboard_timestamp" BEFORE UPDATE ON "public"."sess_whiteboard" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



ALTER TABLE ONLY "public"."auth_user_achievements"
    ADD CONSTRAINT "auth_user_achievements_achievement_id_fkey" FOREIGN KEY ("achievement_id") REFERENCES "public"."cfg_achievements"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."auth_user_achievements"
    ADD CONSTRAINT "auth_user_achievements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."auth_user_preferences"
    ADD CONSTRAINT "auth_user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."auth_user_profiles"
    ADD CONSTRAINT "auth_user_profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."auth_user_profiles"
    ADD CONSTRAINT "auth_user_profiles_tier_fkey" FOREIGN KEY ("tier") REFERENCES "public"."bill_tier_configs"("tier");



ALTER TABLE ONLY "public"."bill_commissions"
    ADD CONSTRAINT "bill_commissions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "public"."bill_coupons"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_commissions"
    ADD CONSTRAINT "bill_commissions_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "public"."bill_referral_partners"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bill_commissions"
    ADD CONSTRAINT "bill_commissions_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "public"."bill_credit_purchases"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bill_coupon_usages"
    ADD CONSTRAINT "bill_coupon_usages_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "public"."bill_coupons"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bill_coupon_usages"
    ADD CONSTRAINT "bill_coupon_usages_ledger_id_fkey" FOREIGN KEY ("ledger_id") REFERENCES "public"."bill_credit_ledger"("id");



ALTER TABLE ONLY "public"."bill_coupon_usages"
    ADD CONSTRAINT "bill_coupon_usages_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "public"."bill_credit_purchases"("id");



ALTER TABLE ONLY "public"."bill_coupon_usages"
    ADD CONSTRAINT "bill_coupon_usages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bill_coupons"
    ADD CONSTRAINT "bill_coupons_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."auth_user_profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_coupons"
    ADD CONSTRAINT "bill_coupons_referrer_id_fkey" FOREIGN KEY ("referrer_id") REFERENCES "public"."bill_referral_partners"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_coupons"
    ADD CONSTRAINT "bill_coupons_restricted_to_user_id_fkey" FOREIGN KEY ("restricted_to_user_id") REFERENCES "public"."auth_user_profiles"("id");



ALTER TABLE ONLY "public"."bill_credit_ledger"
    ADD CONSTRAINT "bill_credit_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_credit_purchases"
    ADD CONSTRAINT "bill_credit_purchases_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "public"."bill_coupons"("id");



ALTER TABLE ONLY "public"."bill_credit_purchases"
    ADD CONSTRAINT "bill_credit_purchases_ledger_id_fkey" FOREIGN KEY ("ledger_id") REFERENCES "public"."bill_credit_ledger"("id");



ALTER TABLE ONLY "public"."bill_credit_purchases"
    ADD CONSTRAINT "bill_credit_purchases_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_payouts"
    ADD CONSTRAINT "bill_payouts_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "public"."bill_referral_partners"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bill_payouts"
    ADD CONSTRAINT "bill_payouts_processed_by_fkey" FOREIGN KEY ("processed_by") REFERENCES "public"."auth_user_profiles"("id");



ALTER TABLE ONLY "public"."bill_referral_partners"
    ADD CONSTRAINT "bill_referral_partners_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "public"."auth_user_profiles"("id");



ALTER TABLE ONLY "public"."bill_referral_partners"
    ADD CONSTRAINT "bill_referral_partners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_subscription_history"
    ADD CONSTRAINT "bill_subscription_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_usage_logs"
    ADD CONSTRAINT "bill_usage_logs_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."cnt_books"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bill_usage_logs"
    ADD CONSTRAINT "bill_usage_logs_ledger_id_fkey" FOREIGN KEY ("ledger_id") REFERENCES "public"."bill_credit_ledger"("id");



ALTER TABLE ONLY "public"."bill_usage_logs"
    ADD CONSTRAINT "bill_usage_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bill_user_quotas"
    ADD CONSTRAINT "bill_user_quotas_tier_fkey" FOREIGN KEY ("tier") REFERENCES "public"."bill_tier_configs"("tier");



ALTER TABLE ONLY "public"."bill_user_quotas"
    ADD CONSTRAINT "bill_user_quotas_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cnt_book_entities"
    ADD CONSTRAINT "cnt_book_entities_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."cnt_books"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cnt_book_entities"
    ADD CONSTRAINT "cnt_book_entities_entity_id_fkey" FOREIGN KEY ("entity_id") REFERENCES "public"."cnt_entities"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cnt_book_sections"
    ADD CONSTRAINT "cnt_book_sections_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."cnt_books"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cnt_books"
    ADD CONSTRAINT "cnt_books_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cnt_books"
    ADD CONSTRAINT "cnt_books_world_id_fkey" FOREIGN KEY ("world_id") REFERENCES "public"."cnt_worlds"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."cnt_entities"
    ADD CONSTRAINT "cnt_entities_template_source_id_fkey" FOREIGN KEY ("template_source_id") REFERENCES "public"."cnt_entities"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."cnt_entities"
    ADD CONSTRAINT "cnt_entities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cnt_entities"
    ADD CONSTRAINT "cnt_entities_world_id_fkey" FOREIGN KEY ("world_id") REFERENCES "public"."cnt_worlds"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cnt_worlds"
    ADD CONSTRAINT "cnt_worlds_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."auth_user_judy_rules_cache"
    ADD CONSTRAINT "fk_judy_cache_user" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."auth_user_judy_interactions"
    ADD CONSTRAINT "fk_judy_interactions_user" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."audit_tos_acceptances"
    ADD CONSTRAINT "fk_tos_user" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sess_ai_assistant"
    ADD CONSTRAINT "sess_ai_assistant_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sess_story_spark_history"
    ADD CONSTRAINT "sess_story_spark_history_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."cnt_books"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sess_story_spark_history"
    ADD CONSTRAINT "sess_story_spark_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sess_whiteboard"
    ADD CONSTRAINT "sess_whiteboard_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."cnt_books"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sess_whiteboard"
    ADD CONSTRAINT "sess_whiteboard_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user_profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sys_export_jobs"
    ADD CONSTRAINT "sys_export_jobs_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."cnt_books"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sys_export_jobs"
    ADD CONSTRAINT "sys_export_jobs_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "public"."cnt_book_sections"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sys_export_jobs"
    ADD CONSTRAINT "sys_export_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE "public"."audit_data_deletion_log" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_deletion_log_insert" ON "public"."audit_data_deletion_log" FOR INSERT TO "service_role" WITH CHECK (true);



CREATE POLICY "audit_deletion_log_select" ON "public"."audit_data_deletion_log" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."audit_tos_acceptances" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_tos_acceptances_insert" ON "public"."audit_tos_acceptances" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "audit_tos_acceptances_select" ON "public"."audit_tos_acceptances" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."auth_user_achievements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "auth_user_achievements_insert" ON "public"."auth_user_achievements" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "auth_user_achievements_select" ON "public"."auth_user_achievements" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "auth_user_achievements_update" ON "public"."auth_user_achievements" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."auth_user_judy_interactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."auth_user_judy_rules_cache" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."auth_user_preferences" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "auth_user_preferences_delete" ON "public"."auth_user_preferences" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "auth_user_preferences_insert" ON "public"."auth_user_preferences" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "auth_user_preferences_select" ON "public"."auth_user_preferences" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "auth_user_preferences_update" ON "public"."auth_user_preferences" FOR UPDATE USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."auth_user_profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "auth_user_profiles_delete" ON "public"."auth_user_profiles" FOR DELETE USING (("auth"."uid"() = "id"));



CREATE POLICY "auth_user_profiles_select" ON "public"."auth_user_profiles" FOR SELECT USING (("auth"."uid"() = "id"));



CREATE POLICY "auth_user_profiles_update" ON "public"."auth_user_profiles" FOR UPDATE USING (("auth"."uid"() = "id"));



ALTER TABLE "public"."bill_commissions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_commissions_partner_select" ON "public"."bill_commissions" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."bill_referral_partners" "rp"
  WHERE (("rp"."id" = "bill_commissions"."partner_id") AND ("rp"."user_id" = "auth"."uid"())))));



CREATE POLICY "bill_commissions_service_role" ON "public"."bill_commissions" TO "service_role" USING (true) WITH CHECK (true);



ALTER TABLE "public"."bill_coupon_usages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_coupon_usages_select" ON "public"."bill_coupon_usages" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."bill_coupons" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_coupons_admin_only" ON "public"."bill_coupons" USING (false);



ALTER TABLE "public"."bill_credit_ledger" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_credit_ledger_select" ON "public"."bill_credit_ledger" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."bill_credit_purchases" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_credit_purchases_select" ON "public"."bill_credit_purchases" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."bill_payouts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_payouts_partner_select" ON "public"."bill_payouts" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."bill_referral_partners" "rp"
  WHERE (("rp"."id" = "bill_payouts"."partner_id") AND ("rp"."user_id" = "auth"."uid"())))));



CREATE POLICY "bill_payouts_service_role" ON "public"."bill_payouts" TO "service_role" USING (true) WITH CHECK (true);



ALTER TABLE "public"."bill_referral_partners" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_referral_partners_own_select" ON "public"."bill_referral_partners" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "bill_referral_partners_service_role" ON "public"."bill_referral_partners" TO "service_role" USING (true) WITH CHECK (true);



ALTER TABLE "public"."bill_subscription_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_subscription_history_delete" ON "public"."bill_subscription_history" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "bill_subscription_history_select" ON "public"."bill_subscription_history" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."bill_tier_configs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_tier_configs_public_read" ON "public"."bill_tier_configs" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."bill_usage_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_usage_logs_delete" ON "public"."bill_usage_logs" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "bill_usage_logs_insert" ON "public"."bill_usage_logs" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "bill_usage_logs_select" ON "public"."bill_usage_logs" FOR SELECT USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."bill_user_quotas" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bill_user_quotas_delete" ON "public"."bill_user_quotas" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "bill_user_quotas_insert" ON "public"."bill_user_quotas" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "bill_user_quotas_select" ON "public"."bill_user_quotas" FOR SELECT USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."cfg_achievements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cfg_achievements_select" ON "public"."cfg_achievements" FOR SELECT USING (true);



ALTER TABLE "public"."cfg_model_configs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cfg_model_configs_public_read" ON "public"."cfg_model_configs" FOR SELECT TO "authenticated", "anon" USING (("active" = true));



ALTER TABLE "public"."cfg_story_spark_tags" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cfg_story_spark_tags_public_read" ON "public"."cfg_story_spark_tags" FOR SELECT USING (("is_active" = true));



CREATE POLICY "cfg_story_spark_tags_service_write" ON "public"."cfg_story_spark_tags" TO "service_role" USING (true);



ALTER TABLE "public"."cnt_book_entities" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cnt_book_entities_delete" ON "public"."cnt_book_entities" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_entities"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



CREATE POLICY "cnt_book_entities_insert" ON "public"."cnt_book_entities" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_entities"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



CREATE POLICY "cnt_book_entities_select" ON "public"."cnt_book_entities" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_entities"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



CREATE POLICY "cnt_book_entities_select_public" ON "public"."cnt_book_entities" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_entities"."book_id") AND ("cnt_books"."is_public" = true)))));



CREATE POLICY "cnt_book_entities_update" ON "public"."cnt_book_entities" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_entities"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



ALTER TABLE "public"."cnt_book_sections" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cnt_book_sections_delete" ON "public"."cnt_book_sections" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_sections"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



CREATE POLICY "cnt_book_sections_insert" ON "public"."cnt_book_sections" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_sections"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



CREATE POLICY "cnt_book_sections_select" ON "public"."cnt_book_sections" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_sections"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



CREATE POLICY "cnt_book_sections_select_public" ON "public"."cnt_book_sections" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_sections"."book_id") AND ("cnt_books"."is_public" = true)))));



CREATE POLICY "cnt_book_sections_update" ON "public"."cnt_book_sections" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "cnt_book_sections"."book_id") AND ("cnt_books"."user_id" = "auth"."uid"())))));



ALTER TABLE "public"."cnt_books" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cnt_books_delete" ON "public"."cnt_books" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_books_insert" ON "public"."cnt_books" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_books_select" ON "public"."cnt_books" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_books_select_public" ON "public"."cnt_books" FOR SELECT TO "authenticated", "anon" USING (("is_public" = true));



CREATE POLICY "cnt_books_update" ON "public"."cnt_books" FOR UPDATE USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."cnt_entities" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cnt_entities_delete" ON "public"."cnt_entities" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_entities_insert" ON "public"."cnt_entities" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_entities_select" ON "public"."cnt_entities" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_entities_update" ON "public"."cnt_entities" FOR UPDATE USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."cnt_worlds" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cnt_worlds_delete" ON "public"."cnt_worlds" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_worlds_insert" ON "public"."cnt_worlds" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_worlds_select" ON "public"."cnt_worlds" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "cnt_worlds_update" ON "public"."cnt_worlds" FOR UPDATE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "judy_cache_insert_own" ON "public"."auth_user_judy_rules_cache" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "judy_cache_select_own" ON "public"."auth_user_judy_rules_cache" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "judy_cache_update_own" ON "public"."auth_user_judy_rules_cache" FOR UPDATE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "judy_interactions_insert_own" ON "public"."auth_user_judy_interactions" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "judy_interactions_select_own" ON "public"."auth_user_judy_interactions" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "judy_interactions_update_own" ON "public"."auth_user_judy_interactions" FOR UPDATE USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."sess_ai_assistant" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sess_ai_assistant_delete" ON "public"."sess_ai_assistant" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "sess_ai_assistant_insert" ON "public"."sess_ai_assistant" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "sess_ai_assistant_select" ON "public"."sess_ai_assistant" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "sess_ai_assistant_update" ON "public"."sess_ai_assistant" FOR UPDATE USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."sess_story_spark_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sess_story_spark_history_user_access" ON "public"."sess_story_spark_history" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."sess_whiteboard" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sess_whiteboard_delete" ON "public"."sess_whiteboard" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "sess_whiteboard_insert" ON "public"."sess_whiteboard" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "sess_whiteboard_select" ON "public"."sess_whiteboard" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "sess_whiteboard_update" ON "public"."sess_whiteboard" FOR UPDATE USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."sys_export_jobs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sys_export_jobs_delete_system_only" ON "public"."sys_export_jobs" FOR DELETE TO "authenticated" USING (false);



CREATE POLICY "sys_export_jobs_insert_own" ON "public"."sys_export_jobs" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "sys_export_jobs_select_own" ON "public"."sys_export_jobs" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "sys_export_jobs_select_public_audio" ON "public"."sys_export_jobs" FOR SELECT TO "authenticated", "anon" USING ((("status" = 'COMPLETED'::"text") AND ("export_type" = 'section-audio'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."cnt_books"
  WHERE (("cnt_books"."id" = "sys_export_jobs"."book_id") AND ("cnt_books"."is_public" = true))))));



CREATE POLICY "sys_export_jobs_update_system_only" ON "public"."sys_export_jobs" FOR UPDATE TO "authenticated" USING (false) WITH CHECK (false);





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."auth_user_achievements";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "service_role";

























































































































































GRANT ALL ON FUNCTION "public"."add_credits_to_user"("p_user_id" "uuid", "p_credits_amount" integer, "p_ledger_type" "text", "p_coupon_id" "uuid", "p_metadata" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."add_credits_to_user"("p_user_id" "uuid", "p_credits_amount" integer, "p_ledger_type" "text", "p_coupon_id" "uuid", "p_metadata" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_credits_to_user"("p_user_id" "uuid", "p_credits_amount" integer, "p_ledger_type" "text", "p_coupon_id" "uuid", "p_metadata" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."cleanup_expired_exports"() TO "anon";
GRANT ALL ON FUNCTION "public"."cleanup_expired_exports"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cleanup_expired_exports"() TO "service_role";



GRANT ALL ON FUNCTION "public"."cleanup_old_deletion_logs"() TO "anon";
GRANT ALL ON FUNCTION "public"."cleanup_old_deletion_logs"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cleanup_old_deletion_logs"() TO "service_role";



GRANT ALL ON FUNCTION "public"."cleanup_old_usage_logs"() TO "anon";
GRANT ALL ON FUNCTION "public"."cleanup_old_usage_logs"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cleanup_old_usage_logs"() TO "service_role";



GRANT ALL ON FUNCTION "public"."cleanup_purchase_ip_addresses"() TO "anon";
GRANT ALL ON FUNCTION "public"."cleanup_purchase_ip_addresses"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cleanup_purchase_ip_addresses"() TO "service_role";



GRANT ALL ON FUNCTION "public"."cleanup_tos_ip_addresses"() TO "anon";
GRANT ALL ON FUNCTION "public"."cleanup_tos_ip_addresses"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cleanup_tos_ip_addresses"() TO "service_role";



GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_referral_coupon"("p_partner_id" "uuid", "p_coupon_code" "text", "p_discount_percent" numeric, "p_commission_percent" numeric, "p_description" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_referral_coupon"("p_partner_id" "uuid", "p_coupon_code" "text", "p_discount_percent" numeric, "p_commission_percent" numeric, "p_description" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_referral_coupon"("p_partner_id" "uuid", "p_coupon_code" "text", "p_discount_percent" numeric, "p_commission_percent" numeric, "p_description" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."deduct_user_credits"("p_user_id" "uuid", "p_credits_to_deduct" integer, "p_operation_type" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."deduct_user_credits"("p_user_id" "uuid", "p_credits_to_deduct" integer, "p_operation_type" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."deduct_user_credits"("p_user_id" "uuid", "p_credits_to_deduct" integer, "p_operation_type" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."find_legal_records_by_email"("p_email" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."find_legal_records_by_email"("p_email" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."find_legal_records_by_email"("p_email" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_current_quota"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_current_quota"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_current_quota"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_partner_statistics"("p_partner_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_partner_statistics"("p_partner_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_partner_statistics"("p_partner_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_achievements"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_achievements"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_achievements"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_credits_summary"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_credits_summary"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_credits_summary"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "postgres";
GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "anon";
GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "authenticated";
GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_profile"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_profile"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_profile"() TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."increment_judy_cache"("p_user_id" "uuid", "p_rule_id" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."increment_judy_cache"("p_user_id" "uuid", "p_rule_id" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_judy_cache"("p_user_id" "uuid", "p_rule_id" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."increment_user_credits"("p_user_id" "uuid", "p_credits_to_add" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."increment_user_credits"("p_user_id" "uuid", "p_credits_to_add" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_user_credits"("p_user_id" "uuid", "p_credits_to_add" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."initialize_achievements_for_all_users"() TO "anon";
GRANT ALL ON FUNCTION "public"."initialize_achievements_for_all_users"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."initialize_achievements_for_all_users"() TO "service_role";



GRANT ALL ON FUNCTION "public"."initialize_achievements_for_user"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."initialize_achievements_for_user"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."initialize_achievements_for_user"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."initialize_user_achievements"() TO "anon";
GRANT ALL ON FUNCTION "public"."initialize_user_achievements"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."initialize_user_achievements"() TO "service_role";



GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "postgres";
GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "anon";
GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "authenticated";
GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "service_role";



GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."log_subscription_upgrade"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_subscription_upgrade"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_subscription_upgrade"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_usage_and_deduct_credits"("p_user_id" "uuid", "p_book_id" "uuid", "p_operation_type" character varying, "p_model_name" character varying, "p_input_tokens" integer, "p_output_tokens" integer, "p_cost_dollars" numeric, "p_provider" character varying, "p_endpoint" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."log_usage_and_deduct_credits"("p_user_id" "uuid", "p_book_id" "uuid", "p_operation_type" character varying, "p_model_name" character varying, "p_input_tokens" integer, "p_output_tokens" integer, "p_cost_dollars" numeric, "p_provider" character varying, "p_endpoint" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_usage_and_deduct_credits"("p_user_id" "uuid", "p_book_id" "uuid", "p_operation_type" character varying, "p_model_name" character varying, "p_input_tokens" integer, "p_output_tokens" integer, "p_cost_dollars" numeric, "p_provider" character varying, "p_endpoint" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."process_partner_payout"("p_partner_id" "uuid", "p_payout_method" "text", "p_payout_reference" "text", "p_processed_by" "uuid", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."process_partner_payout"("p_partner_id" "uuid", "p_payout_method" "text", "p_payout_reference" "text", "p_processed_by" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."process_partner_payout"("p_partner_id" "uuid", "p_payout_method" "text", "p_payout_reference" "text", "p_processed_by" "uuid", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_credit_purchase_with_consent"("p_user_id" "uuid", "p_email" character varying, "p_package_id" "text", "p_credits_purchased" integer, "p_price_cents" integer, "p_withdrawal_consent" boolean, "p_withdrawal_consent_timestamp" timestamp with time zone, "p_withdrawal_consent_text" "text", "p_payment_reference" character varying, "p_payment_status" "text", "p_coupon_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."record_credit_purchase_with_consent"("p_user_id" "uuid", "p_email" character varying, "p_package_id" "text", "p_credits_purchased" integer, "p_price_cents" integer, "p_withdrawal_consent" boolean, "p_withdrawal_consent_timestamp" timestamp with time zone, "p_withdrawal_consent_text" "text", "p_payment_reference" character varying, "p_payment_status" "text", "p_coupon_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_credit_purchase_with_consent"("p_user_id" "uuid", "p_email" character varying, "p_package_id" "text", "p_credits_purchased" integer, "p_price_cents" integer, "p_withdrawal_consent" boolean, "p_withdrawal_consent_timestamp" timestamp with time zone, "p_withdrawal_consent_text" "text", "p_payment_reference" character varying, "p_payment_status" "text", "p_coupon_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_referral_commission"("p_purchase_id" "uuid", "p_coupon_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."record_referral_commission"("p_purchase_id" "uuid", "p_coupon_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_referral_commission"("p_purchase_id" "uuid", "p_coupon_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_tos_acceptance"("p_user_id" "uuid", "p_email" character varying, "p_tos_version" character varying, "p_ip_address" "inet", "p_user_agent" "text", "p_acceptance_method" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."record_tos_acceptance"("p_user_id" "uuid", "p_email" character varying, "p_tos_version" character varying, "p_ip_address" "inet", "p_user_agent" "text", "p_acceptance_method" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_tos_acceptance"("p_user_id" "uuid", "p_email" character varying, "p_tos_version" character varying, "p_ip_address" "inet", "p_user_agent" "text", "p_acceptance_method" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_quota_period_end_date"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_quota_period_end_date"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_quota_period_end_date"() TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "anon";
GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "anon";
GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."update_achievement_progress"("p_user_id" "uuid", "p_requirement_type" "text", "p_increment" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."update_achievement_progress"("p_user_id" "uuid", "p_requirement_type" "text", "p_increment" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_achievement_progress"("p_user_id" "uuid", "p_requirement_type" "text", "p_increment" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."update_books_last_modified"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_books_last_modified"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_books_last_modified"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_cfg_story_spark_tags_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_cfg_story_spark_tags_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_cfg_story_spark_tags_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



GRANT ALL ON FUNCTION "public"."upgrade_user_tier_atomic"("p_user_id" "uuid", "p_new_tier" character varying, "p_credits_to_add" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."upgrade_user_tier_atomic"("p_user_id" "uuid", "p_new_tier" character varying, "p_credits_to_add" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."upgrade_user_tier_atomic"("p_user_id" "uuid", "p_new_tier" character varying, "p_credits_to_add" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_coupon"("p_coupon_code" "text", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."validate_coupon"("p_coupon_code" "text", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_coupon"("p_coupon_code" "text", "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "service_role";












GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "service_role";









GRANT ALL ON TABLE "public"."audit_data_deletion_log" TO "anon";
GRANT ALL ON TABLE "public"."audit_data_deletion_log" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_data_deletion_log" TO "service_role";



GRANT ALL ON TABLE "public"."audit_tos_acceptances" TO "anon";
GRANT ALL ON TABLE "public"."audit_tos_acceptances" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_tos_acceptances" TO "service_role";



GRANT ALL ON TABLE "public"."auth_user_achievements" TO "anon";
GRANT ALL ON TABLE "public"."auth_user_achievements" TO "authenticated";
GRANT ALL ON TABLE "public"."auth_user_achievements" TO "service_role";



GRANT ALL ON TABLE "public"."auth_user_judy_interactions" TO "anon";
GRANT ALL ON TABLE "public"."auth_user_judy_interactions" TO "authenticated";
GRANT ALL ON TABLE "public"."auth_user_judy_interactions" TO "service_role";



GRANT ALL ON TABLE "public"."auth_user_judy_rules_cache" TO "anon";
GRANT ALL ON TABLE "public"."auth_user_judy_rules_cache" TO "authenticated";
GRANT ALL ON TABLE "public"."auth_user_judy_rules_cache" TO "service_role";



GRANT ALL ON TABLE "public"."auth_user_preferences" TO "anon";
GRANT ALL ON TABLE "public"."auth_user_preferences" TO "authenticated";
GRANT ALL ON TABLE "public"."auth_user_preferences" TO "service_role";



GRANT ALL ON TABLE "public"."auth_user_profiles" TO "anon";
GRANT ALL ON TABLE "public"."auth_user_profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."auth_user_profiles" TO "service_role";



GRANT ALL ON TABLE "public"."bill_commissions" TO "anon";
GRANT ALL ON TABLE "public"."bill_commissions" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_commissions" TO "service_role";



GRANT ALL ON TABLE "public"."bill_coupon_usages" TO "anon";
GRANT ALL ON TABLE "public"."bill_coupon_usages" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_coupon_usages" TO "service_role";



GRANT ALL ON SEQUENCE "public"."bill_coupon_usages_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."bill_coupon_usages_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."bill_coupon_usages_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."bill_coupons" TO "anon";
GRANT ALL ON TABLE "public"."bill_coupons" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_coupons" TO "service_role";



GRANT ALL ON TABLE "public"."bill_credit_ledger" TO "anon";
GRANT ALL ON TABLE "public"."bill_credit_ledger" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_credit_ledger" TO "service_role";



GRANT ALL ON SEQUENCE "public"."bill_credit_ledger_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."bill_credit_ledger_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."bill_credit_ledger_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."bill_credit_purchases" TO "anon";
GRANT ALL ON TABLE "public"."bill_credit_purchases" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_credit_purchases" TO "service_role";



GRANT ALL ON TABLE "public"."bill_referral_partners" TO "anon";
GRANT ALL ON TABLE "public"."bill_referral_partners" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_referral_partners" TO "service_role";



GRANT ALL ON TABLE "public"."bill_partner_dashboard" TO "anon";
GRANT ALL ON TABLE "public"."bill_partner_dashboard" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_partner_dashboard" TO "service_role";



GRANT ALL ON TABLE "public"."bill_payouts" TO "anon";
GRANT ALL ON TABLE "public"."bill_payouts" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_payouts" TO "service_role";



GRANT ALL ON TABLE "public"."bill_subscription_history" TO "anon";
GRANT ALL ON TABLE "public"."bill_subscription_history" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_subscription_history" TO "service_role";



GRANT ALL ON SEQUENCE "public"."bill_subscription_history_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."bill_subscription_history_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."bill_subscription_history_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."bill_tier_configs" TO "anon";
GRANT ALL ON TABLE "public"."bill_tier_configs" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_tier_configs" TO "service_role";



GRANT ALL ON TABLE "public"."bill_usage_logs" TO "anon";
GRANT ALL ON TABLE "public"."bill_usage_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_usage_logs" TO "service_role";



GRANT ALL ON TABLE "public"."cfg_model_configs" TO "anon";
GRANT ALL ON TABLE "public"."cfg_model_configs" TO "authenticated";
GRANT ALL ON TABLE "public"."cfg_model_configs" TO "service_role";



GRANT ALL ON TABLE "public"."bill_usage_logs_enriched" TO "anon";
GRANT ALL ON TABLE "public"."bill_usage_logs_enriched" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_usage_logs_enriched" TO "service_role";



GRANT ALL ON TABLE "public"."bill_user_quotas" TO "anon";
GRANT ALL ON TABLE "public"."bill_user_quotas" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_user_quotas" TO "service_role";



GRANT ALL ON TABLE "public"."bill_user_credit_summary" TO "anon";
GRANT ALL ON TABLE "public"."bill_user_credit_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."bill_user_credit_summary" TO "service_role";



GRANT ALL ON TABLE "public"."cfg_achievements" TO "anon";
GRANT ALL ON TABLE "public"."cfg_achievements" TO "authenticated";
GRANT ALL ON TABLE "public"."cfg_achievements" TO "service_role";



GRANT ALL ON SEQUENCE "public"."cfg_model_configs_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."cfg_model_configs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."cfg_model_configs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."cfg_story_spark_tags" TO "anon";
GRANT ALL ON TABLE "public"."cfg_story_spark_tags" TO "authenticated";
GRANT ALL ON TABLE "public"."cfg_story_spark_tags" TO "service_role";



GRANT ALL ON TABLE "public"."cnt_book_entities" TO "anon";
GRANT ALL ON TABLE "public"."cnt_book_entities" TO "authenticated";
GRANT ALL ON TABLE "public"."cnt_book_entities" TO "service_role";



GRANT ALL ON TABLE "public"."cnt_book_sections" TO "anon";
GRANT ALL ON TABLE "public"."cnt_book_sections" TO "authenticated";
GRANT ALL ON TABLE "public"."cnt_book_sections" TO "service_role";



GRANT ALL ON TABLE "public"."cnt_books" TO "anon";
GRANT ALL ON TABLE "public"."cnt_books" TO "authenticated";
GRANT ALL ON TABLE "public"."cnt_books" TO "service_role";



GRANT ALL ON TABLE "public"."cnt_entities" TO "anon";
GRANT ALL ON TABLE "public"."cnt_entities" TO "authenticated";
GRANT ALL ON TABLE "public"."cnt_entities" TO "service_role";



GRANT ALL ON TABLE "public"."cnt_worlds" TO "anon";
GRANT ALL ON TABLE "public"."cnt_worlds" TO "authenticated";
GRANT ALL ON TABLE "public"."cnt_worlds" TO "service_role";



GRANT ALL ON TABLE "public"."sess_ai_assistant" TO "anon";
GRANT ALL ON TABLE "public"."sess_ai_assistant" TO "authenticated";
GRANT ALL ON TABLE "public"."sess_ai_assistant" TO "service_role";



GRANT ALL ON TABLE "public"."sess_story_spark_history" TO "anon";
GRANT ALL ON TABLE "public"."sess_story_spark_history" TO "authenticated";
GRANT ALL ON TABLE "public"."sess_story_spark_history" TO "service_role";



GRANT ALL ON TABLE "public"."sess_whiteboard" TO "anon";
GRANT ALL ON TABLE "public"."sess_whiteboard" TO "authenticated";
GRANT ALL ON TABLE "public"."sess_whiteboard" TO "service_role";



GRANT ALL ON TABLE "public"."sys_export_jobs" TO "anon";
GRANT ALL ON TABLE "public"."sys_export_jobs" TO "authenticated";
GRANT ALL ON TABLE "public"."sys_export_jobs" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































drop extension if exists "pg_net";

drop policy "bill_tier_configs_public_read" on "public"."bill_tier_configs";

drop policy "cfg_model_configs_public_read" on "public"."cfg_model_configs";

drop policy "cnt_book_entities_select_public" on "public"."cnt_book_entities";

drop policy "cnt_book_sections_select_public" on "public"."cnt_book_sections";

drop policy "cnt_books_select_public" on "public"."cnt_books";

drop policy "sys_export_jobs_select_public_audio" on "public"."sys_export_jobs";

alter table "public"."cfg_model_configs" drop constraint "cfg_model_configs_provider_check";

alter table "public"."cfg_model_configs" drop constraint "chk_model_type";

alter table "public"."cfg_story_spark_tags" drop constraint "cfg_story_spark_tags_category_check";

alter table "public"."cfg_model_configs" add constraint "cfg_model_configs_provider_check" CHECK (((provider)::text = ANY ((ARRAY['anthropic'::character varying, 'google'::character varying, 'openai'::character varying, 'ollama'::character varying, 'requesty'::character varying, 'azure'::character varying, 'bedrock'::character varying, 'vertex'::character varying, 'elevenlabs'::character varying, 'playht'::character varying, 'stability'::character varying, 'midjourney'::character varying, 'replicate'::character varying, 'edenai'::character varying])::text[]))) not valid;

alter table "public"."cfg_model_configs" validate constraint "cfg_model_configs_provider_check";

alter table "public"."cfg_model_configs" add constraint "chk_model_type" CHECK (((model_type)::text = ANY ((ARRAY['llm'::character varying, 'tts'::character varying, 't2image'::character varying, 'stt'::character varying, 'embedding'::character varying, 'i2image'::character varying])::text[]))) not valid;

alter table "public"."cfg_model_configs" validate constraint "chk_model_type";

alter table "public"."cfg_story_spark_tags" add constraint "cfg_story_spark_tags_category_check" CHECK (((category)::text = ANY ((ARRAY['hero'::character varying, 'setting'::character varying, 'mood'::character varying, 'genre'::character varying])::text[]))) not valid;

alter table "public"."cfg_story_spark_tags" validate constraint "cfg_story_spark_tags_category_check";


  create policy "bill_tier_configs_public_read"
  on "public"."bill_tier_configs"
  as permissive
  for select
  to anon, authenticated
using (true);



  create policy "cfg_model_configs_public_read"
  on "public"."cfg_model_configs"
  as permissive
  for select
  to anon, authenticated
using ((active = true));



  create policy "cnt_book_entities_select_public"
  on "public"."cnt_book_entities"
  as permissive
  for select
  to anon, authenticated
using ((EXISTS ( SELECT 1
   FROM public.cnt_books
  WHERE ((cnt_books.id = cnt_book_entities.book_id) AND (cnt_books.is_public = true)))));



  create policy "cnt_book_sections_select_public"
  on "public"."cnt_book_sections"
  as permissive
  for select
  to anon, authenticated
using ((EXISTS ( SELECT 1
   FROM public.cnt_books
  WHERE ((cnt_books.id = cnt_book_sections.book_id) AND (cnt_books.is_public = true)))));



  create policy "cnt_books_select_public"
  on "public"."cnt_books"
  as permissive
  for select
  to anon, authenticated
using ((is_public = true));



  create policy "sys_export_jobs_select_public_audio"
  on "public"."sys_export_jobs"
  as permissive
  for select
  to anon, authenticated
using (((status = 'COMPLETED'::text) AND (export_type = 'section-audio'::text) AND (EXISTS ( SELECT 1
   FROM public.cnt_books
  WHERE ((cnt_books.id = sys_export_jobs.book_id) AND (cnt_books.is_public = true))))));


CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


