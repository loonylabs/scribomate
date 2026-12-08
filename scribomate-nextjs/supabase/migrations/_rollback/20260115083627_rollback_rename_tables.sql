-- ============================================================================
-- ROLLBACK Migration: Restore original table names
-- WARNING: Only use if migration fails or critical issues found
-- Date: 2026-01-15
-- ============================================================================

-- IMPORTANT: This file is a BACKUP. Do NOT apply automatically.
-- To use: Copy contents and run manually if rollback needed.

-- ============================================================================
-- PART 1: RESTORE TABLE NAMES
-- ============================================================================

-- User Domain (user_ -> auth_)
ALTER TABLE user_profiles RENAME TO auth_user_profiles;
ALTER TABLE user_preferences RENAME TO auth_user_preferences;
ALTER TABLE user_achievements RENAME TO auth_user_achievements;
ALTER TABLE user_judy_interactions RENAME TO auth_user_judy_interactions;
ALTER TABLE user_judy_rules_cache RENAME TO auth_user_judy_rules_cache;

-- Billing Domain
ALTER TABLE bill_quota_balances RENAME TO bill_user_quotas;
ALTER TABLE bill_coupon_codes RENAME TO bill_coupons;
ALTER TABLE bill_referral_rewards RENAME TO bill_user_referral_rewards;
ALTER TABLE bill_partner_accounts RENAME TO bill_referral_partners;
ALTER TABLE bill_partner_commissions RENAME TO bill_commissions;
ALTER TABLE bill_partner_payouts RENAME TO bill_payouts;

-- Session Domain
ALTER TABLE sess_story_spark RENAME TO sess_story_spark_history;

-- Config Domain
ALTER TABLE cfg_models RENAME TO cfg_model_configs;
ALTER TABLE cfg_story_spark RENAME TO cfg_story_spark_tags;

-- Audit Domain (aud_ -> audit_)
ALTER TABLE aud_tos_acceptances RENAME TO audit_tos_acceptances;
ALTER TABLE aud_deletion_log RENAME TO audit_data_deletion_log;

-- System Domain
ALTER TABLE sys_jobs_export RENAME TO sys_export_jobs;

-- ============================================================================
-- PART 2: RESTORE VIEWS
-- ============================================================================

DROP VIEW IF EXISTS bill_credit_summary_view CASCADE;
DROP VIEW IF EXISTS bill_usage_view CASCADE;
DROP VIEW IF EXISTS bill_partner_dashboard_view CASCADE;
DROP VIEW IF EXISTS cfg_models_view CASCADE;

-- Recreate with original names
CREATE OR REPLACE VIEW bill_user_credit_summary
WITH (security_invoker = true)
AS SELECT
  up.id as user_id,
  up.tier,
  COALESCE(q.credits, 0) as credits_remaining,
  COUNT(cp.id) FILTER (WHERE cp.payment_status = 'completed') as packages_purchased,
  SUM(cp.credits_purchased) FILTER (WHERE cp.payment_status = 'completed') as total_credits_purchased,
  MAX(cl.created_at) as last_transaction
FROM auth_user_profiles up
LEFT JOIN bill_user_quotas q ON up.id = q.user_id
LEFT JOIN bill_credit_purchases cp ON up.id = cp.user_id
LEFT JOIN bill_credit_ledger cl ON up.id = cl.user_id
GROUP BY up.id, up.tier, q.credits;

CREATE OR REPLACE VIEW bill_usage_logs_enriched
WITH (security_invoker = true)
AS SELECT
  l.*,
  COALESCE(c.model_family, l.operation_type) AS model_family
FROM bill_usage_logs l
LEFT JOIN cfg_model_configs c ON l.model_name = c.model_name;

CREATE OR REPLACE VIEW bill_partner_dashboard
WITH (security_invoker = true)
AS SELECT
  rp.id AS partner_id,
  rp.name,
  rp.email,
  rp.status,
  rp.default_commission_percent,
  rp.total_earned,
  rp.total_paid,
  rp.pending_balance,
  (SELECT count(*) FROM bill_coupons c WHERE c.referrer_id = rp.id AND c.is_active = true) AS active_coupons,
  (SELECT count(*) FROM bill_commissions cm WHERE cm.partner_id = rp.id) AS total_conversions,
  (SELECT count(*) FROM bill_commissions cm WHERE cm.partner_id = rp.id AND cm.status = 'pending') AS pending_commissions,
  rp.created_at
FROM bill_referral_partners rp;

-- NOTE: v_llm_models never existed in the original schema, so we don't recreate it
-- The cfg_models_view was a NEW view created in the rename migration

-- ============================================================================
-- NOTE: The following cannot be restored automatically:
-- - bill_subscription_history (was dropped)
-- - Functions need to be manually reverted
-- - RLS policy names need to be manually reverted
-- ============================================================================
