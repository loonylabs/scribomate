-- ========================================
-- Migration: Add DELETE RLS policies for user data
-- ========================================
-- Version: 011
-- Description: Add missing DELETE policies to enable user account deletion
-- Created: 2025-11-21
--
-- PROBLEM:
-- User account deletion was failing silently because RLS policies were
-- blocking DELETE operations on user_profiles, user_quotas, and usage_logs.
-- Only books table had a DELETE policy.
--
-- SOLUTION:
-- Add DELETE policies to all user-related tables to allow authenticated users
-- to delete their own data (indirectly via backend API with service role key).
--
-- Note: Service role key bypasses RLS, so these policies are more for
-- completeness and future enhancements.
-- ========================================

-- Add DELETE policy for user_profiles
DROP POLICY IF EXISTS user_profiles_delete_policy ON public.user_profiles;
CREATE POLICY user_profiles_delete_policy ON public.user_profiles
  FOR DELETE USING (auth.uid() = id);

-- Add DELETE policy for user_quotas
DROP POLICY IF EXISTS user_quotas_delete_policy ON public.user_quotas;
CREATE POLICY user_quotas_delete_policy ON public.user_quotas
  FOR DELETE USING (auth.uid() = user_id);

-- Add DELETE policy for usage_logs
DROP POLICY IF EXISTS usage_logs_delete_policy ON public.usage_logs;
CREATE POLICY usage_logs_delete_policy ON public.usage_logs
  FOR DELETE USING (auth.uid() = user_id);

-- Add DELETE policy for subscription_history
DROP POLICY IF EXISTS subscription_history_delete_policy ON public.subscription_history;
CREATE POLICY subscription_history_delete_policy ON public.subscription_history
  FOR DELETE USING (auth.uid() = user_id);

-- ========================================
-- Verify policies are in place
-- ========================================
-- SELECT
--   schemaname,
--   tablename,
--   policyname,
--   qual AS using_expression,
--   with_check
-- FROM pg_policies
-- WHERE schemaname = 'public'
-- ORDER BY tablename, policyname;
