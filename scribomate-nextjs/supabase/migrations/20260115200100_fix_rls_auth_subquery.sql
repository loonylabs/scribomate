-- ============================================================================
-- Migration: Fix RLS auth.uid() performance issue with subquery wrapper
-- ============================================================================
-- Priority: HIGH (Performance)
-- Issue: RLS policies using auth.uid() without subquery wrapper cause
--        re-evaluation for EVERY row instead of once per query
-- Impact: 20-40% faster queries at scale
-- Reference: Supabase Performance Advisor Report 2026-01-15
--
-- Fix: Change auth.uid() to (SELECT auth.uid()) in all USING/WITH CHECK clauses
--
-- Pattern:
--   BEFORE: USING (user_id = auth.uid())     -- Evaluates for EVERY row
--   AFTER:  USING (user_id = (SELECT auth.uid()))  -- Evaluates ONCE per query
-- ============================================================================

-- ============================================================================
-- SECTION 1: CONTENT TABLES (cnt_*)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- cnt_books (4 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS cnt_books_select ON cnt_books;
CREATE POLICY cnt_books_select ON cnt_books
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_books_insert ON cnt_books;
CREATE POLICY cnt_books_insert ON cnt_books
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_books_update ON cnt_books;
CREATE POLICY cnt_books_update ON cnt_books
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_books_delete ON cnt_books;
CREATE POLICY cnt_books_delete ON cnt_books
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- Public books policy (no auth.uid(), kept as-is)
DROP POLICY IF EXISTS cnt_books_select_public ON cnt_books;
CREATE POLICY cnt_books_select_public ON cnt_books
    FOR SELECT TO anon, authenticated
    USING (is_public = true);

-- -----------------------------------------------------------------------------
-- cnt_book_entities (4 policies)
-- Note: This table has no user_id column - uses EXISTS subquery via cnt_books
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS cnt_book_entities_select ON cnt_book_entities;
CREATE POLICY cnt_book_entities_select ON cnt_book_entities
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_entities.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_book_entities_insert ON cnt_book_entities;
CREATE POLICY cnt_book_entities_insert ON cnt_book_entities
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_entities.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_book_entities_update ON cnt_book_entities;
CREATE POLICY cnt_book_entities_update ON cnt_book_entities
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_entities.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_book_entities_delete ON cnt_book_entities;
CREATE POLICY cnt_book_entities_delete ON cnt_book_entities
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_entities.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

-- Public book entities policy (no auth.uid(), kept as-is)
DROP POLICY IF EXISTS cnt_book_entities_select_public ON cnt_book_entities;
CREATE POLICY cnt_book_entities_select_public ON cnt_book_entities
    FOR SELECT TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_entities.book_id
            AND cnt_books.is_public = true
        )
    );

-- -----------------------------------------------------------------------------
-- cnt_book_sections (4 policies)
-- Note: This table has no user_id column - uses EXISTS subquery via cnt_books
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS cnt_book_sections_select ON cnt_book_sections;
CREATE POLICY cnt_book_sections_select ON cnt_book_sections
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_sections.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_book_sections_insert ON cnt_book_sections;
CREATE POLICY cnt_book_sections_insert ON cnt_book_sections
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_sections.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_book_sections_update ON cnt_book_sections;
CREATE POLICY cnt_book_sections_update ON cnt_book_sections
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_sections.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_book_sections_delete ON cnt_book_sections;
CREATE POLICY cnt_book_sections_delete ON cnt_book_sections
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_sections.book_id
            AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

-- Public book sections policy (no auth.uid(), kept as-is)
DROP POLICY IF EXISTS cnt_book_sections_select_public ON cnt_book_sections;
CREATE POLICY cnt_book_sections_select_public ON cnt_book_sections
    FOR SELECT TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_sections.book_id
            AND cnt_books.is_public = true
        )
    );

-- -----------------------------------------------------------------------------
-- cnt_entities (4 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS cnt_entities_select ON cnt_entities;
CREATE POLICY cnt_entities_select ON cnt_entities
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_entities_insert ON cnt_entities;
CREATE POLICY cnt_entities_insert ON cnt_entities
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_entities_update ON cnt_entities;
CREATE POLICY cnt_entities_update ON cnt_entities
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_entities_delete ON cnt_entities;
CREATE POLICY cnt_entities_delete ON cnt_entities
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- cnt_worlds (4 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS cnt_worlds_select ON cnt_worlds;
CREATE POLICY cnt_worlds_select ON cnt_worlds
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_worlds_insert ON cnt_worlds;
CREATE POLICY cnt_worlds_insert ON cnt_worlds
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_worlds_update ON cnt_worlds;
CREATE POLICY cnt_worlds_update ON cnt_worlds
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_worlds_delete ON cnt_worlds;
CREATE POLICY cnt_worlds_delete ON cnt_worlds
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));


-- ============================================================================
-- SECTION 2: SESSION TABLES (sess_*)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- sess_whiteboard (4 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS sess_whiteboard_select ON sess_whiteboard;
CREATE POLICY sess_whiteboard_select ON sess_whiteboard
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sess_whiteboard_insert ON sess_whiteboard;
CREATE POLICY sess_whiteboard_insert ON sess_whiteboard
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sess_whiteboard_update ON sess_whiteboard;
CREATE POLICY sess_whiteboard_update ON sess_whiteboard
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sess_whiteboard_delete ON sess_whiteboard;
CREATE POLICY sess_whiteboard_delete ON sess_whiteboard
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- sess_ai_assistant (4 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS sess_ai_assistant_select ON sess_ai_assistant;
CREATE POLICY sess_ai_assistant_select ON sess_ai_assistant
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sess_ai_assistant_insert ON sess_ai_assistant;
CREATE POLICY sess_ai_assistant_insert ON sess_ai_assistant
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sess_ai_assistant_update ON sess_ai_assistant;
CREATE POLICY sess_ai_assistant_update ON sess_ai_assistant
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sess_ai_assistant_delete ON sess_ai_assistant;
CREATE POLICY sess_ai_assistant_delete ON sess_ai_assistant
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- sess_story_spark (1 policy - ALL)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS sess_story_spark_user_access ON sess_story_spark;
CREATE POLICY sess_story_spark_user_access ON sess_story_spark
    FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));


-- ============================================================================
-- SECTION 3: USER TABLES (user_*)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- user_profiles (3 policies - no INSERT, created via trigger)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS user_profiles_select ON user_profiles;
CREATE POLICY user_profiles_select ON user_profiles
    FOR SELECT TO authenticated
    USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_profiles_update ON user_profiles;
CREATE POLICY user_profiles_update ON user_profiles
    FOR UPDATE TO authenticated
    USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_profiles_delete ON user_profiles;
CREATE POLICY user_profiles_delete ON user_profiles
    FOR DELETE TO authenticated
    USING (id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- user_preferences (4 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS user_preferences_select ON user_preferences;
CREATE POLICY user_preferences_select ON user_preferences
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_preferences_insert ON user_preferences;
CREATE POLICY user_preferences_insert ON user_preferences
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_preferences_update ON user_preferences;
CREATE POLICY user_preferences_update ON user_preferences
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_preferences_delete ON user_preferences;
CREATE POLICY user_preferences_delete ON user_preferences
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- user_achievements (3 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS user_achievements_select ON user_achievements;
CREATE POLICY user_achievements_select ON user_achievements
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_achievements_insert ON user_achievements;
CREATE POLICY user_achievements_insert ON user_achievements
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_achievements_update ON user_achievements;
CREATE POLICY user_achievements_update ON user_achievements
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- user_judy_interactions (3 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS judy_interactions_select_own ON user_judy_interactions;
CREATE POLICY user_judy_interactions_select ON user_judy_interactions
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS judy_interactions_insert_own ON user_judy_interactions;
CREATE POLICY user_judy_interactions_insert ON user_judy_interactions
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS judy_interactions_update_own ON user_judy_interactions;
CREATE POLICY user_judy_interactions_update ON user_judy_interactions
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- user_judy_rules_cache (3 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS judy_cache_select_own ON user_judy_rules_cache;
CREATE POLICY user_judy_rules_cache_select ON user_judy_rules_cache
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS judy_cache_insert_own ON user_judy_rules_cache;
CREATE POLICY user_judy_rules_cache_insert ON user_judy_rules_cache
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS judy_cache_update_own ON user_judy_rules_cache;
CREATE POLICY user_judy_rules_cache_update ON user_judy_rules_cache
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()));


-- ============================================================================
-- SECTION 4: BILLING TABLES (bill_*)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- bill_quota_balances (3 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_quota_balances_select ON bill_quota_balances;
CREATE POLICY bill_quota_balances_select ON bill_quota_balances
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS bill_quota_balances_insert ON bill_quota_balances;
CREATE POLICY bill_quota_balances_insert ON bill_quota_balances
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS bill_quota_balances_delete ON bill_quota_balances;
CREATE POLICY bill_quota_balances_delete ON bill_quota_balances
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- bill_usage_logs (3 policies)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_usage_logs_select ON bill_usage_logs;
CREATE POLICY bill_usage_logs_select ON bill_usage_logs
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS bill_usage_logs_insert ON bill_usage_logs;
CREATE POLICY bill_usage_logs_insert ON bill_usage_logs
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS bill_usage_logs_delete ON bill_usage_logs;
CREATE POLICY bill_usage_logs_delete ON bill_usage_logs
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- bill_credit_ledger (1 policy - SELECT only)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_credit_ledger_select ON bill_credit_ledger;
CREATE POLICY bill_credit_ledger_select ON bill_credit_ledger
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- bill_credit_purchases (1 policy - SELECT only)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_credit_purchases_select ON bill_credit_purchases;
CREATE POLICY bill_credit_purchases_select ON bill_credit_purchases
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- bill_coupon_usages (1 policy - SELECT only)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_coupon_usages_select ON bill_coupon_usages;
CREATE POLICY bill_coupon_usages_select ON bill_coupon_usages
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- -----------------------------------------------------------------------------
-- bill_partner_accounts (1 policy - own select)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_partner_accounts_own_select ON bill_partner_accounts;
CREATE POLICY bill_partner_accounts_own_select ON bill_partner_accounts
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- Service role policy (no auth.uid(), kept as-is)
-- bill_partner_accounts_service_role already exists

-- -----------------------------------------------------------------------------
-- bill_partner_commissions (1 policy - partner select via EXISTS)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_partner_commissions_partner_select ON bill_partner_commissions;
CREATE POLICY bill_partner_commissions_partner_select ON bill_partner_commissions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM bill_partner_accounts rp
            WHERE rp.id = bill_partner_commissions.partner_id
            AND rp.user_id = (SELECT auth.uid())
        )
    );

-- Service role policy (no auth.uid(), kept as-is)
-- bill_partner_commissions_service_role already exists

-- -----------------------------------------------------------------------------
-- bill_partner_payouts (1 policy - partner select via EXISTS)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_partner_payouts_partner_select ON bill_partner_payouts;
CREATE POLICY bill_partner_payouts_partner_select ON bill_partner_payouts
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM bill_partner_accounts rp
            WHERE rp.id = bill_partner_payouts.partner_id
            AND rp.user_id = (SELECT auth.uid())
        )
    );

-- Service role policy (no auth.uid(), kept as-is)
-- bill_partner_payouts_service_role already exists

-- -----------------------------------------------------------------------------
-- bill_referral_rewards (1 policy - own select)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bill_referral_rewards_own_select ON bill_referral_rewards;
CREATE POLICY bill_referral_rewards_own_select ON bill_referral_rewards
    FOR SELECT TO authenticated
    USING (referrer_user_id = (SELECT auth.uid()));

-- Service role policy (no auth.uid(), kept as-is)
-- bill_referral_rewards_service_role already exists


-- ============================================================================
-- SECTION 5: AUDIT TABLES (aud_*)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- aud_tos_acceptances (1 policy - SELECT only)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS aud_tos_acceptances_select ON aud_tos_acceptances;
CREATE POLICY aud_tos_acceptances_select ON aud_tos_acceptances
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- INSERT policy (WITH CHECK true) already exists and doesn't use auth.uid()
-- aud_tos_acceptances_insert - kept as-is


-- ============================================================================
-- SECTION 6: SYSTEM TABLES (sys_*)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- sys_jobs_export (2 policies with auth.uid())
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS sys_jobs_export_select_own ON sys_jobs_export;
CREATE POLICY sys_jobs_export_select_own ON sys_jobs_export
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sys_jobs_export_insert_own ON sys_jobs_export;
CREATE POLICY sys_jobs_export_insert_own ON sys_jobs_export
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

-- Public audio policy (no auth.uid(), kept as-is)
-- sys_jobs_export_select_public_audio already exists

-- Update/Delete system-only policies (no auth.uid(), kept as-is)
-- sys_jobs_export_update_system_only already exists
-- sys_jobs_export_delete_system_only already exists


-- ============================================================================
-- SUMMARY
-- ============================================================================
-- Fixed 60 RLS policies across 24 tables with (SELECT auth.uid()) wrapper:
--
-- Content tables (cnt_*): 20 policies
--   - cnt_books: 4 policies
--   - cnt_book_entities: 4 policies
--   - cnt_book_sections: 4 policies
--   - cnt_entities: 4 policies
--   - cnt_worlds: 4 policies
--
-- Session tables (sess_*): 9 policies
--   - sess_whiteboard: 4 policies
--   - sess_ai_assistant: 4 policies
--   - sess_story_spark: 1 policy (ALL)
--
-- User tables (user_*): 16 policies
--   - user_profiles: 3 policies
--   - user_preferences: 4 policies
--   - user_achievements: 3 policies
--   - user_judy_interactions: 3 policies
--   - user_judy_rules_cache: 3 policies
--
-- Billing tables (bill_*): 12 policies
--   - bill_quota_balances: 3 policies
--   - bill_usage_logs: 3 policies
--   - bill_credit_ledger: 1 policy
--   - bill_credit_purchases: 1 policy
--   - bill_coupon_usages: 1 policy
--   - bill_partner_accounts: 1 policy
--   - bill_partner_commissions: 1 policy
--   - bill_partner_payouts: 1 policy
--   - bill_referral_rewards: 1 policy
--
-- Audit tables (aud_*): 1 policy
--   - aud_tos_acceptances: 1 policy
--
-- System tables (sys_*): 2 policies
--   - sys_jobs_export: 2 policies
--
-- Public/service_role policies without auth.uid() were kept as-is.
-- ============================================================================
