-- ============================================================================
-- Migration: Rename DB objects for consistency after table renaming
-- ============================================================================
-- PostgreSQL does NOT automatically rename constraints, indexes, triggers,
-- and policies when tables are renamed. This migration updates all these
-- objects to match the new table names.
--
-- Table Mapping (old -> new):
--   auth_user_profiles       -> user_profiles
--   auth_user_preferences    -> user_preferences
--   auth_user_achievements   -> user_achievements
--   auth_user_judy_interactions -> user_judy_interactions
--   auth_user_judy_rules_cache -> user_judy_rules_cache
--   bill_user_quotas         -> bill_quota_balances
--   bill_coupons             -> bill_coupon_codes
--   bill_referral_partners   -> bill_partner_accounts
--   bill_commissions         -> bill_partner_commissions
--   bill_payouts             -> bill_partner_payouts
--   bill_user_referral_rewards -> bill_referral_rewards
--   audit_tos_acceptances    -> aud_tos_acceptances
--   audit_data_deletion_log  -> aud_deletion_log
--   sess_story_spark_history -> sess_story_spark
--   cfg_model_configs        -> cfg_models
--   cfg_story_spark_tags     -> cfg_story_spark
--   sys_export_jobs          -> sys_jobs_export
-- ============================================================================

-- ============================================================================
-- PART 1: CONSTRAINTS
-- ============================================================================

-- -----------------------------------------------------------------------------
-- user_profiles (was auth_user_profiles)
-- -----------------------------------------------------------------------------
ALTER TABLE user_profiles RENAME CONSTRAINT auth_user_profiles_pkey TO user_profiles_pkey;
ALTER TABLE user_profiles RENAME CONSTRAINT auth_user_profiles_id_fkey TO user_profiles_id_fkey;
ALTER TABLE user_profiles RENAME CONSTRAINT auth_user_profiles_role_check TO user_profiles_role_check;
ALTER TABLE user_profiles RENAME CONSTRAINT auth_user_profiles_tier_fkey TO user_profiles_tier_fkey;

-- -----------------------------------------------------------------------------
-- user_preferences (was auth_user_preferences)
-- -----------------------------------------------------------------------------
ALTER TABLE user_preferences RENAME CONSTRAINT auth_user_preferences_pkey TO user_preferences_pkey;
ALTER TABLE user_preferences RENAME CONSTRAINT auth_user_preferences_user_id_fkey TO user_preferences_user_id_fkey;
ALTER TABLE user_preferences RENAME CONSTRAINT auth_user_preferences_user_id_preference_type_preference_ke_key TO user_preferences_user_id_preference_type_preference_key_key;

-- -----------------------------------------------------------------------------
-- user_achievements (was auth_user_achievements)
-- -----------------------------------------------------------------------------
ALTER TABLE user_achievements RENAME CONSTRAINT auth_user_achievements_pkey TO user_achievements_pkey;
ALTER TABLE user_achievements RENAME CONSTRAINT auth_user_achievements_achievement_id_fkey TO user_achievements_achievement_id_fkey;
ALTER TABLE user_achievements RENAME CONSTRAINT auth_user_achievements_user_id_fkey TO user_achievements_user_id_fkey;
ALTER TABLE user_achievements RENAME CONSTRAINT auth_user_achievements_user_id_achievement_id_key TO user_achievements_user_id_achievement_id_key;

-- -----------------------------------------------------------------------------
-- user_judy_interactions (was auth_user_judy_interactions)
-- -----------------------------------------------------------------------------
ALTER TABLE user_judy_interactions RENAME CONSTRAINT auth_user_judy_interactions_pkey TO user_judy_interactions_pkey;

-- -----------------------------------------------------------------------------
-- user_judy_rules_cache (was auth_user_judy_rules_cache)
-- -----------------------------------------------------------------------------
ALTER TABLE user_judy_rules_cache RENAME CONSTRAINT auth_user_judy_rules_cache_pkey TO user_judy_rules_cache_pkey;

-- -----------------------------------------------------------------------------
-- bill_quota_balances (was bill_user_quotas)
-- -----------------------------------------------------------------------------
ALTER TABLE bill_quota_balances RENAME CONSTRAINT bill_user_quotas_pkey TO bill_quota_balances_pkey;
ALTER TABLE bill_quota_balances RENAME CONSTRAINT bill_user_quotas_user_id_fkey TO bill_quota_balances_user_id_fkey;
ALTER TABLE bill_quota_balances RENAME CONSTRAINT bill_user_quotas_tier_fkey TO bill_quota_balances_tier_fkey;
ALTER TABLE bill_quota_balances RENAME CONSTRAINT bill_user_quotas_user_id_period_start_date_key TO bill_quota_balances_user_id_period_start_date_key;

-- -----------------------------------------------------------------------------
-- bill_coupon_codes (was bill_coupons)
-- -----------------------------------------------------------------------------
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_pkey TO bill_coupon_codes_pkey;
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_code_key TO bill_coupon_codes_code_key;
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_created_by_fkey TO bill_coupon_codes_created_by_fkey;
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_owner_user_id_fkey TO bill_coupon_codes_owner_user_id_fkey;
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_referrer_id_fkey TO bill_coupon_codes_referrer_id_fkey;
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_restricted_to_user_id_fkey TO bill_coupon_codes_restricted_to_user_id_fkey;
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_commission_percent_check TO bill_coupon_codes_commission_percent_check;
ALTER TABLE bill_coupon_codes RENAME CONSTRAINT bill_coupons_referrer_credit_percent_check TO bill_coupon_codes_referrer_credit_percent_check;

-- -----------------------------------------------------------------------------
-- bill_partner_accounts (was bill_referral_partners)
-- -----------------------------------------------------------------------------
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_pkey TO bill_partner_accounts_pkey;
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_email_key TO bill_partner_accounts_email_key;
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_ls_affiliate_id_key TO bill_partner_accounts_ls_affiliate_id_key;
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_user_id_fkey TO bill_partner_accounts_user_id_fkey;
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_approved_by_fkey TO bill_partner_accounts_approved_by_fkey;
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_default_commission_percent_check TO bill_partner_accounts_default_commission_percent_check;
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_payout_method_check TO bill_partner_accounts_payout_method_check;
ALTER TABLE bill_partner_accounts RENAME CONSTRAINT bill_referral_partners_status_check TO bill_partner_accounts_status_check;

-- -----------------------------------------------------------------------------
-- bill_partner_commissions (was bill_commissions)
-- -----------------------------------------------------------------------------
ALTER TABLE bill_partner_commissions RENAME CONSTRAINT bill_commissions_pkey TO bill_partner_commissions_pkey;
ALTER TABLE bill_partner_commissions RENAME CONSTRAINT bill_commissions_partner_id_fkey TO bill_partner_commissions_partner_id_fkey;
ALTER TABLE bill_partner_commissions RENAME CONSTRAINT bill_commissions_purchase_id_fkey TO bill_partner_commissions_purchase_id_fkey;
ALTER TABLE bill_partner_commissions RENAME CONSTRAINT bill_commissions_coupon_id_fkey TO bill_partner_commissions_coupon_id_fkey;
ALTER TABLE bill_partner_commissions RENAME CONSTRAINT bill_commissions_partner_id_purchase_id_key TO bill_partner_commissions_partner_id_purchase_id_key;
ALTER TABLE bill_partner_commissions RENAME CONSTRAINT bill_commissions_status_check TO bill_partner_commissions_status_check;

-- -----------------------------------------------------------------------------
-- bill_partner_payouts (was bill_payouts)
-- -----------------------------------------------------------------------------
ALTER TABLE bill_partner_payouts RENAME CONSTRAINT bill_payouts_pkey TO bill_partner_payouts_pkey;
ALTER TABLE bill_partner_payouts RENAME CONSTRAINT bill_payouts_partner_id_fkey TO bill_partner_payouts_partner_id_fkey;
ALTER TABLE bill_partner_payouts RENAME CONSTRAINT bill_payouts_processed_by_fkey TO bill_partner_payouts_processed_by_fkey;
ALTER TABLE bill_partner_payouts RENAME CONSTRAINT bill_payouts_amount_cents_check TO bill_partner_payouts_amount_cents_check;
ALTER TABLE bill_partner_payouts RENAME CONSTRAINT bill_payouts_status_check TO bill_partner_payouts_status_check;

-- -----------------------------------------------------------------------------
-- bill_referral_rewards (was bill_user_referral_rewards)
-- -----------------------------------------------------------------------------
ALTER TABLE bill_referral_rewards RENAME CONSTRAINT bill_user_referral_rewards_pkey TO bill_referral_rewards_pkey;
ALTER TABLE bill_referral_rewards RENAME CONSTRAINT bill_user_referral_rewards_ledger_id_fkey TO bill_referral_rewards_ledger_id_fkey;
ALTER TABLE bill_referral_rewards RENAME CONSTRAINT bill_user_referral_rewards_coupon_id_fkey TO bill_referral_rewards_coupon_id_fkey;
ALTER TABLE bill_referral_rewards RENAME CONSTRAINT bill_user_referral_rewards_purchase_id_fkey TO bill_referral_rewards_purchase_id_fkey;
ALTER TABLE bill_referral_rewards RENAME CONSTRAINT bill_user_referral_rewards_referrer_user_id_fkey TO bill_referral_rewards_referrer_user_id_fkey;
ALTER TABLE bill_referral_rewards RENAME CONSTRAINT bill_user_referral_rewards_unique_purchase TO bill_referral_rewards_unique_purchase;
ALTER TABLE bill_referral_rewards RENAME CONSTRAINT bill_user_referral_rewards_credits_earned_check TO bill_referral_rewards_credits_earned_check;

-- -----------------------------------------------------------------------------
-- aud_tos_acceptances (was audit_tos_acceptances)
-- -----------------------------------------------------------------------------
ALTER TABLE aud_tos_acceptances RENAME CONSTRAINT audit_tos_acceptances_pkey TO aud_tos_acceptances_pkey;

-- -----------------------------------------------------------------------------
-- aud_deletion_log (was audit_data_deletion_log)
-- -----------------------------------------------------------------------------
ALTER TABLE aud_deletion_log RENAME CONSTRAINT audit_data_deletion_log_pkey TO aud_deletion_log_pkey;

-- -----------------------------------------------------------------------------
-- sess_story_spark (was sess_story_spark_history)
-- -----------------------------------------------------------------------------
ALTER TABLE sess_story_spark RENAME CONSTRAINT sess_story_spark_history_pkey TO sess_story_spark_pkey;
ALTER TABLE sess_story_spark RENAME CONSTRAINT sess_story_spark_history_user_id_fkey TO sess_story_spark_user_id_fkey;
ALTER TABLE sess_story_spark RENAME CONSTRAINT sess_story_spark_history_book_id_fkey TO sess_story_spark_book_id_fkey;

-- -----------------------------------------------------------------------------
-- cfg_models (was cfg_model_configs)
-- -----------------------------------------------------------------------------
ALTER TABLE cfg_models RENAME CONSTRAINT cfg_model_configs_pkey TO cfg_models_pkey;
ALTER TABLE cfg_models RENAME CONSTRAINT cfg_model_configs_model_name_key TO cfg_models_model_name_key;
ALTER TABLE cfg_models RENAME CONSTRAINT cfg_model_configs_provider_check TO cfg_models_provider_check;
ALTER TABLE cfg_models RENAME CONSTRAINT cfg_model_configs_cost_score_check TO cfg_models_cost_score_check;
ALTER TABLE cfg_models RENAME CONSTRAINT cfg_model_configs_quality_score_check TO cfg_models_quality_score_check;
ALTER TABLE cfg_models RENAME CONSTRAINT cfg_model_configs_speed_score_check TO cfg_models_speed_score_check;

-- -----------------------------------------------------------------------------
-- cfg_story_spark (was cfg_story_spark_tags)
-- -----------------------------------------------------------------------------
ALTER TABLE cfg_story_spark RENAME CONSTRAINT cfg_story_spark_tags_pkey TO cfg_story_spark_pkey;
ALTER TABLE cfg_story_spark RENAME CONSTRAINT cfg_story_spark_tags_category_key_key TO cfg_story_spark_category_key_key;
ALTER TABLE cfg_story_spark RENAME CONSTRAINT cfg_story_spark_tags_category_check TO cfg_story_spark_category_check;

-- -----------------------------------------------------------------------------
-- sys_jobs_export (was sys_export_jobs)
-- -----------------------------------------------------------------------------
ALTER TABLE sys_jobs_export RENAME CONSTRAINT sys_export_jobs_pkey TO sys_jobs_export_pkey;
ALTER TABLE sys_jobs_export RENAME CONSTRAINT sys_export_jobs_user_id_fkey TO sys_jobs_export_user_id_fkey;
ALTER TABLE sys_jobs_export RENAME CONSTRAINT sys_export_jobs_book_id_fkey TO sys_jobs_export_book_id_fkey;
ALTER TABLE sys_jobs_export RENAME CONSTRAINT sys_export_jobs_section_id_fkey TO sys_jobs_export_section_id_fkey;
ALTER TABLE sys_jobs_export RENAME CONSTRAINT sys_export_jobs_status_check TO sys_jobs_export_status_check;
ALTER TABLE sys_jobs_export RENAME CONSTRAINT sys_export_jobs_export_type_check TO sys_jobs_export_export_type_check;


-- ============================================================================
-- PART 2: INDEXES
-- ============================================================================

-- -----------------------------------------------------------------------------
-- user_profiles (was auth_user_profiles)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_auth_user_profiles_role RENAME TO idx_user_profiles_role;

-- -----------------------------------------------------------------------------
-- user_preferences (was auth_user_preferences)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_auth_user_preferences_user_type RENAME TO idx_user_preferences_user_type;

-- -----------------------------------------------------------------------------
-- user_achievements (was auth_user_achievements)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_auth_user_achievements_user_id RENAME TO idx_user_achievements_user_id;
ALTER INDEX idx_auth_user_achievements_unlocked RENAME TO idx_user_achievements_unlocked;

-- -----------------------------------------------------------------------------
-- bill_quota_balances (was bill_user_quotas)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_bill_user_quotas_user_period RENAME TO idx_bill_quota_balances_user_period;
ALTER INDEX idx_bill_user_quotas_period_end RENAME TO idx_bill_quota_balances_period_end;

-- -----------------------------------------------------------------------------
-- bill_coupon_codes (was bill_coupons)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_bill_coupons_code RENAME TO idx_bill_coupon_codes_code;
ALTER INDEX idx_bill_coupons_owner_user_id RENAME TO idx_bill_coupon_codes_owner_user_id;
ALTER INDEX idx_bill_coupons_referrer_id RENAME TO idx_bill_coupon_codes_referrer_id;

-- -----------------------------------------------------------------------------
-- bill_partner_accounts (was bill_referral_partners)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_bill_referral_partners_user_id RENAME TO idx_bill_partner_accounts_user_id;
ALTER INDEX idx_bill_referral_partners_email RENAME TO idx_bill_partner_accounts_email;
ALTER INDEX idx_bill_referral_partners_status RENAME TO idx_bill_partner_accounts_status;
ALTER INDEX idx_bill_referral_partners_ls_affiliate_id RENAME TO idx_bill_partner_accounts_ls_affiliate_id;

-- -----------------------------------------------------------------------------
-- bill_partner_commissions (was bill_commissions)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_bill_commissions_partner_id RENAME TO idx_bill_partner_commissions_partner_id;
ALTER INDEX idx_bill_commissions_purchase_id RENAME TO idx_bill_partner_commissions_purchase_id;
ALTER INDEX idx_bill_commissions_status RENAME TO idx_bill_partner_commissions_status;
ALTER INDEX idx_bill_commissions_pending RENAME TO idx_bill_partner_commissions_pending;

-- -----------------------------------------------------------------------------
-- bill_referral_rewards (was bill_user_referral_rewards)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_bill_user_referral_rewards_referrer RENAME TO idx_bill_referral_rewards_referrer;
ALTER INDEX idx_bill_user_referral_rewards_created RENAME TO idx_bill_referral_rewards_created;

-- -----------------------------------------------------------------------------
-- aud_tos_acceptances (was audit_tos_acceptances)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_audit_tos_user_id RENAME TO idx_aud_tos_acceptances_user_id;
ALTER INDEX idx_audit_tos_email RENAME TO idx_aud_tos_acceptances_email;
ALTER INDEX idx_audit_tos_email_ci RENAME TO idx_aud_tos_acceptances_email_ci;
ALTER INDEX idx_audit_tos_accepted_at RENAME TO idx_aud_tos_acceptances_accepted_at;

-- -----------------------------------------------------------------------------
-- aud_deletion_log (was audit_data_deletion_log)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_audit_deletion_log_table RENAME TO idx_aud_deletion_log_table;
ALTER INDEX idx_audit_deletion_log_executed_at RENAME TO idx_aud_deletion_log_executed_at;

-- -----------------------------------------------------------------------------
-- sess_story_spark (was sess_story_spark_history)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_sess_story_spark_history_user RENAME TO idx_sess_story_spark_user;
ALTER INDEX idx_sess_story_spark_history_user_tags RENAME TO idx_sess_story_spark_user_tags;

-- -----------------------------------------------------------------------------
-- cfg_models (was cfg_model_configs)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_cfg_model_configs_model_name RENAME TO idx_cfg_models_model_name;
ALTER INDEX idx_cfg_model_configs_provider RENAME TO idx_cfg_models_provider;
ALTER INDEX idx_cfg_model_configs_type RENAME TO idx_cfg_models_type;
ALTER INDEX idx_cfg_model_configs_family RENAME TO idx_cfg_models_family;
ALTER INDEX idx_cfg_model_configs_tts_active RENAME TO idx_cfg_models_tts_active;

-- -----------------------------------------------------------------------------
-- cfg_story_spark (was cfg_story_spark_tags)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_cfg_story_spark_tags_active RENAME TO idx_cfg_story_spark_active;

-- -----------------------------------------------------------------------------
-- sys_jobs_export (was sys_export_jobs)
-- -----------------------------------------------------------------------------
ALTER INDEX idx_sys_export_jobs_user_id RENAME TO idx_sys_jobs_export_user_id;
ALTER INDEX idx_sys_export_jobs_book_id RENAME TO idx_sys_jobs_export_book_id;
ALTER INDEX idx_sys_export_jobs_section_id RENAME TO idx_sys_jobs_export_section_id;
ALTER INDEX idx_sys_export_jobs_status RENAME TO idx_sys_jobs_export_status;
ALTER INDEX idx_sys_export_jobs_created_at RENAME TO idx_sys_jobs_export_created_at;
ALTER INDEX idx_sys_export_jobs_expires_at RENAME TO idx_sys_jobs_export_expires_at;
ALTER INDEX idx_sys_export_jobs_section_audio_history RENAME TO idx_sys_jobs_export_section_audio_history;


-- ============================================================================
-- PART 3: TRIGGERS
-- ============================================================================

-- -----------------------------------------------------------------------------
-- user_profiles (was auth_user_profiles)
-- -----------------------------------------------------------------------------
ALTER TRIGGER update_auth_user_profiles_timestamp ON user_profiles RENAME TO update_user_profiles_timestamp;

-- -----------------------------------------------------------------------------
-- user_preferences (was auth_user_preferences)
-- -----------------------------------------------------------------------------
ALTER TRIGGER update_auth_user_preferences_timestamp ON user_preferences RENAME TO update_user_preferences_timestamp;

-- -----------------------------------------------------------------------------
-- user_achievements (was auth_user_achievements)
-- -----------------------------------------------------------------------------
ALTER TRIGGER update_auth_user_achievements_timestamp ON user_achievements RENAME TO update_user_achievements_timestamp;

-- -----------------------------------------------------------------------------
-- bill_quota_balances (was bill_user_quotas)
-- -----------------------------------------------------------------------------
ALTER TRIGGER update_bill_user_quotas_timestamp ON bill_quota_balances RENAME TO update_bill_quota_balances_timestamp;

-- -----------------------------------------------------------------------------
-- bill_partner_accounts (was bill_referral_partners)
-- -----------------------------------------------------------------------------
ALTER TRIGGER update_bill_referral_partners_timestamp ON bill_partner_accounts RENAME TO update_bill_partner_accounts_timestamp;

-- -----------------------------------------------------------------------------
-- bill_partner_commissions (was bill_commissions)
-- -----------------------------------------------------------------------------
ALTER TRIGGER update_bill_commissions_timestamp ON bill_partner_commissions RENAME TO update_bill_partner_commissions_timestamp;


-- ============================================================================
-- PART 4: RLS POLICIES (DROP + CREATE - no RENAME available)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- user_profiles (was auth_user_profiles)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS auth_user_profiles_select ON user_profiles;
CREATE POLICY user_profiles_select ON user_profiles
    FOR SELECT TO public
    USING (auth.uid() = id);

DROP POLICY IF EXISTS auth_user_profiles_update ON user_profiles;
CREATE POLICY user_profiles_update ON user_profiles
    FOR UPDATE TO public
    USING (auth.uid() = id);

DROP POLICY IF EXISTS auth_user_profiles_delete ON user_profiles;
CREATE POLICY user_profiles_delete ON user_profiles
    FOR DELETE TO public
    USING (auth.uid() = id);

-- -----------------------------------------------------------------------------
-- user_preferences (was auth_user_preferences)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS auth_user_preferences_select ON user_preferences;
CREATE POLICY user_preferences_select ON user_preferences
    FOR SELECT TO public
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS auth_user_preferences_insert ON user_preferences;
CREATE POLICY user_preferences_insert ON user_preferences
    FOR INSERT TO public
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS auth_user_preferences_update ON user_preferences;
CREATE POLICY user_preferences_update ON user_preferences
    FOR UPDATE TO public
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS auth_user_preferences_delete ON user_preferences;
CREATE POLICY user_preferences_delete ON user_preferences
    FOR DELETE TO public
    USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- user_achievements (was auth_user_achievements)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS auth_user_achievements_select ON user_achievements;
CREATE POLICY user_achievements_select ON user_achievements
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS auth_user_achievements_insert ON user_achievements;
CREATE POLICY user_achievements_insert ON user_achievements
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS auth_user_achievements_update ON user_achievements;
CREATE POLICY user_achievements_update ON user_achievements
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- bill_quota_balances (was bill_user_quotas)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_user_quotas_select ON bill_quota_balances;
CREATE POLICY bill_quota_balances_select ON bill_quota_balances
    FOR SELECT TO public
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS bill_user_quotas_insert ON bill_quota_balances;
CREATE POLICY bill_quota_balances_insert ON bill_quota_balances
    FOR INSERT TO public
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS bill_user_quotas_delete ON bill_quota_balances;
CREATE POLICY bill_quota_balances_delete ON bill_quota_balances
    FOR DELETE TO public
    USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- bill_coupon_codes (was bill_coupons)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_coupons_admin_only ON bill_coupon_codes;
CREATE POLICY bill_coupon_codes_admin_only ON bill_coupon_codes
    FOR ALL TO public
    USING (false);

-- -----------------------------------------------------------------------------
-- bill_partner_accounts (was bill_referral_partners)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_referral_partners_own_select ON bill_partner_accounts;
CREATE POLICY bill_partner_accounts_own_select ON bill_partner_accounts
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

DROP POLICY IF EXISTS bill_referral_partners_service_role ON bill_partner_accounts;
CREATE POLICY bill_partner_accounts_service_role ON bill_partner_accounts
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- bill_partner_commissions (was bill_commissions)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_commissions_partner_select ON bill_partner_commissions;
CREATE POLICY bill_partner_commissions_partner_select ON bill_partner_commissions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM bill_partner_accounts rp
            WHERE rp.id = bill_partner_commissions.partner_id
            AND rp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS bill_commissions_service_role ON bill_partner_commissions;
CREATE POLICY bill_partner_commissions_service_role ON bill_partner_commissions
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- bill_partner_payouts (was bill_payouts)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_payouts_partner_select ON bill_partner_payouts;
CREATE POLICY bill_partner_payouts_partner_select ON bill_partner_payouts
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM bill_partner_accounts rp
            WHERE rp.id = bill_partner_payouts.partner_id
            AND rp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS bill_payouts_service_role ON bill_partner_payouts;
CREATE POLICY bill_partner_payouts_service_role ON bill_partner_payouts
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- bill_referral_rewards (was bill_user_referral_rewards)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_user_referral_rewards_own_select ON bill_referral_rewards;
CREATE POLICY bill_referral_rewards_own_select ON bill_referral_rewards
    FOR SELECT TO authenticated
    USING (referrer_user_id = auth.uid());

DROP POLICY IF EXISTS bill_user_referral_rewards_service_role ON bill_referral_rewards;
CREATE POLICY bill_referral_rewards_service_role ON bill_referral_rewards
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- aud_tos_acceptances (was audit_tos_acceptances)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_tos_acceptances_select ON aud_tos_acceptances;
CREATE POLICY aud_tos_acceptances_select ON aud_tos_acceptances
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

DROP POLICY IF EXISTS audit_tos_acceptances_insert ON aud_tos_acceptances;
CREATE POLICY aud_tos_acceptances_insert ON aud_tos_acceptances
    FOR INSERT TO authenticated
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- aud_deletion_log (was audit_data_deletion_log)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_deletion_log_select ON aud_deletion_log;
CREATE POLICY aud_deletion_log_select ON aud_deletion_log
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS audit_deletion_log_insert ON aud_deletion_log;
CREATE POLICY aud_deletion_log_insert ON aud_deletion_log
    FOR INSERT TO service_role
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- sess_story_spark (was sess_story_spark_history)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS sess_story_spark_history_user_access ON sess_story_spark;
CREATE POLICY sess_story_spark_user_access ON sess_story_spark
    FOR ALL TO public
    USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- cfg_models (was cfg_model_configs)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS cfg_model_configs_public_read ON cfg_models;
CREATE POLICY cfg_models_public_read ON cfg_models
    FOR SELECT TO anon, authenticated
    USING (active = true);

-- -----------------------------------------------------------------------------
-- cfg_story_spark (was cfg_story_spark_tags)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS cfg_story_spark_tags_public_read ON cfg_story_spark;
CREATE POLICY cfg_story_spark_public_read ON cfg_story_spark
    FOR SELECT TO public
    USING (is_active = true);

DROP POLICY IF EXISTS cfg_story_spark_tags_service_write ON cfg_story_spark;
CREATE POLICY cfg_story_spark_service_write ON cfg_story_spark
    FOR ALL TO service_role
    USING (true);

-- -----------------------------------------------------------------------------
-- sys_jobs_export (was sys_export_jobs)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS sys_export_jobs_select_own ON sys_jobs_export;
CREATE POLICY sys_jobs_export_select_own ON sys_jobs_export
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS sys_export_jobs_select_public_audio ON sys_jobs_export;
CREATE POLICY sys_jobs_export_select_public_audio ON sys_jobs_export
    FOR SELECT TO anon, authenticated
    USING (
        status = 'COMPLETED'::text
        AND export_type = 'section-audio'::text
        AND EXISTS (
            SELECT 1
            FROM cnt_books
            WHERE cnt_books.id = sys_jobs_export.book_id
            AND cnt_books.is_public = true
        )
    );

DROP POLICY IF EXISTS sys_export_jobs_insert_own ON sys_jobs_export;
CREATE POLICY sys_jobs_export_insert_own ON sys_jobs_export
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS sys_export_jobs_update_system_only ON sys_jobs_export;
CREATE POLICY sys_jobs_export_update_system_only ON sys_jobs_export
    FOR UPDATE TO authenticated
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS sys_export_jobs_delete_system_only ON sys_jobs_export;
CREATE POLICY sys_jobs_export_delete_system_only ON sys_jobs_export
    FOR DELETE TO authenticated
    USING (false);


-- ============================================================================
-- SUMMARY
-- ============================================================================
-- Renamed:
--   - 64 constraints
--   - 37 indexes
--   - 6 triggers
--   - 33 RLS policies (recreated via DROP + CREATE)
-- ============================================================================
