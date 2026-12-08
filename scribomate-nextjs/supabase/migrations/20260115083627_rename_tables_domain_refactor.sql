-- ============================================================================
-- Migration: Domain-based Table Renaming
-- Description: Rename tables for consistent domain/subdomain naming conventions
-- Date: 2026-01-15
-- Branch: refactor/table-domain-renaming
-- Plan: docs/refactoringplans/dbchanges/00_MASTER_DB_RENAMING.md
-- ============================================================================

-- ============================================================================
-- PART 0: DROP UNUSED TABLE AND RELATED OBJECTS (before renames)
-- ============================================================================

-- Drop trigger BEFORE renaming auth_user_profiles (trigger is on old table name)
DROP TRIGGER IF EXISTS tr_log_subscription_upgrade ON auth_user_profiles;
DROP TRIGGER IF EXISTS log_subscription_upgrade_trigger ON auth_user_profiles;
DROP FUNCTION IF EXISTS log_subscription_upgrade() CASCADE;

-- Drop the unused table
DROP TABLE IF EXISTS bill_subscription_history CASCADE;

-- ============================================================================
-- PART 1: TABLE RENAMES
-- ============================================================================

-- -----------------------------------------------------------------------------
-- User Domain (auth_ -> user_)
-- 5 tables: profiles, preferences, achievements, judy_interactions, judy_rules_cache
-- -----------------------------------------------------------------------------

ALTER TABLE auth_user_profiles RENAME TO user_profiles;
ALTER TABLE auth_user_preferences RENAME TO user_preferences;
ALTER TABLE auth_user_achievements RENAME TO user_achievements;
ALTER TABLE auth_user_judy_interactions RENAME TO user_judy_interactions;
ALTER TABLE auth_user_judy_rules_cache RENAME TO user_judy_rules_cache;

-- -----------------------------------------------------------------------------
-- Billing Domain (subdomain consistency)
-- 6 tables renamed for consistent subdomain pattern
-- -----------------------------------------------------------------------------

ALTER TABLE bill_user_quotas RENAME TO bill_quota_balances;
ALTER TABLE bill_coupons RENAME TO bill_coupon_codes;
ALTER TABLE bill_user_referral_rewards RENAME TO bill_referral_rewards;
ALTER TABLE bill_referral_partners RENAME TO bill_partner_accounts;
ALTER TABLE bill_commissions RENAME TO bill_partner_commissions;
ALTER TABLE bill_payouts RENAME TO bill_partner_payouts;

-- -----------------------------------------------------------------------------
-- Session Domain
-- 1 table: story_spark_history -> story_spark
-- -----------------------------------------------------------------------------

ALTER TABLE sess_story_spark_history RENAME TO sess_story_spark;

-- -----------------------------------------------------------------------------
-- Config Domain
-- 2 tables: consistent naming (cfg_story_spark matches sess_story_spark)
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_model_configs RENAME TO cfg_models;
ALTER TABLE cfg_story_spark_tags RENAME TO cfg_story_spark;

-- -----------------------------------------------------------------------------
-- Audit Domain (audit_ -> aud_)
-- 2 tables: shorter prefix
-- -----------------------------------------------------------------------------

ALTER TABLE audit_tos_acceptances RENAME TO aud_tos_acceptances;
ALTER TABLE audit_data_deletion_log RENAME TO aud_deletion_log;

-- -----------------------------------------------------------------------------
-- System Domain (subdomain pattern)
-- 1 table: export_jobs -> jobs_export
-- -----------------------------------------------------------------------------

ALTER TABLE sys_export_jobs RENAME TO sys_jobs_export;

-- ============================================================================
-- PART 2: VIEW RENAMES (Drop and Recreate with new names)
-- ============================================================================

-- Note: PostgreSQL doesn't support ALTER VIEW ... RENAME TO
-- We must drop and recreate views

-- -----------------------------------------------------------------------------
-- Drop old views
-- -----------------------------------------------------------------------------

DROP VIEW IF EXISTS bill_user_credit_summary CASCADE;
DROP VIEW IF EXISTS bill_usage_logs_enriched CASCADE;
DROP VIEW IF EXISTS bill_partner_dashboard CASCADE;
DROP VIEW IF EXISTS v_llm_models CASCADE;

-- -----------------------------------------------------------------------------
-- Recreate: bill_credit_summary_view
-- Purpose: User credit dashboard aggregation
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW bill_credit_summary_view
WITH (security_invoker = true)
AS SELECT
  up.id as user_id,
  up.tier,
  COALESCE(q.credits, 0) as credits_remaining,
  COUNT(cp.id) FILTER (WHERE cp.payment_status = 'completed') as packages_purchased,
  SUM(cp.credits_purchased) FILTER (WHERE cp.payment_status = 'completed') as total_credits_purchased,
  MAX(cl.created_at) as last_transaction
FROM user_profiles up
LEFT JOIN bill_quota_balances q ON up.id = q.user_id
LEFT JOIN bill_credit_purchases cp ON up.id = cp.user_id
LEFT JOIN bill_credit_ledger cl ON up.id = cl.user_id
GROUP BY up.id, up.tier, q.credits;

-- -----------------------------------------------------------------------------
-- Recreate: bill_usage_view
-- Purpose: Usage logs enriched with model family from config
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW bill_usage_view
WITH (security_invoker = true)
AS SELECT
  l.*,
  COALESCE(c.model_family, l.operation_type) AS model_family_resolved
FROM bill_usage_logs l
LEFT JOIN cfg_models c ON l.model_name = c.model_name;

-- -----------------------------------------------------------------------------
-- Recreate: bill_partner_dashboard_view
-- Purpose: Partner statistics for affiliate dashboard
-- Based on original bill_partner_dashboard structure
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW bill_partner_dashboard_view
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
  (SELECT count(*) FROM bill_coupon_codes c WHERE c.referrer_id = rp.id AND c.is_active = true) AS active_coupons,
  (SELECT count(*) FROM bill_partner_commissions cm WHERE cm.partner_id = rp.id) AS total_conversions,
  (SELECT count(*) FROM bill_partner_commissions cm WHERE cm.partner_id = rp.id AND cm.status = 'pending') AS pending_commissions,
  rp.created_at
FROM bill_partner_accounts rp;

-- -----------------------------------------------------------------------------
-- Recreate: cfg_models_view
-- Purpose: List of available AI models for frontend
-- Note: Uses actual column names from cfg_model_configs (now cfg_models)
-- Capabilities (vision, tools, pricing) are in the capabilities JSONB column
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW cfg_models_view
WITH (security_invoker = true)
AS SELECT
  model_name,
  provider,
  model_family,
  model_type,
  active,
  quality_score,
  speed_score,
  cost_score,
  capabilities,
  properties
FROM cfg_models
WHERE active = true
ORDER BY provider, model_family, model_name;

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

-- Note: PostgreSQL automatically updates function references when tables are renamed.
-- Existing functions will continue to work with the new table names.

-- Add comment to track migration
COMMENT ON SCHEMA public IS 'Schema refactored: 2026-01-15 - Domain-based naming conventions applied. See docs/refactoringplans/dbchanges/';
