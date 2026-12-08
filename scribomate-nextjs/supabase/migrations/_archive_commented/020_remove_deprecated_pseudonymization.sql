-- ============================================================================
-- Migration 020: Remove Deprecated Pseudonymization
-- ============================================================================
-- Date: 2026-01-07
-- Purpose: Remove deprecated pseudonymization function and related columns
--          after switching to real deletion via deleteUser()
--
-- Background:
--   - Old flow: pseudonymize_user_account() + ban → users could NOT re-register
--   - New flow: deleteUserData() + anonymizeLegalRecords() + deleteUser()
--               → users CAN re-register with same email
--
-- Changes:
--   1. DROP pseudonymize_user_account() function (no longer used)
--   2. DROP deleted_at column from auth_user_profiles (soft-delete no longer used)
--   3. DROP idx_auth_user_profiles_deleted_at index
--
-- Rollback: See bottom of file
-- ============================================================================

-- ============================================================================
-- SECTION 1: DROP FUNCTION
-- ============================================================================

-- Remove the deprecated pseudonymization function
-- This function is no longer called - we now use:
--   1. EntityCascadeService.deleteUserData()
--   2. EntityCascadeService.anonymizeLegalRecords()
--   3. supabaseAdmin.auth.admin.deleteUser()
DROP FUNCTION IF EXISTS public.pseudonymize_user_account(UUID);

-- ============================================================================
-- SECTION 2: DROP COLUMN AND INDEX
-- ============================================================================

-- Remove the deleted_at index first
DROP INDEX IF EXISTS public.idx_auth_user_profiles_deleted_at;

-- Remove the deleted_at column (no longer needed for soft-delete)
-- Note: This column was added in migration 019 for pseudonymization tracking
-- Since we now do real deletion, this column is no longer populated
ALTER TABLE public.auth_user_profiles
DROP COLUMN IF EXISTS deleted_at;

-- ============================================================================
-- SECTION 3: UPDATE COMMENTS
-- ============================================================================

COMMENT ON TABLE public.auth_user_profiles IS
'User profiles extending Supabase auth.users. Account deletion is now REAL deletion via deleteUser() API - users CAN re-register with same email. Legal records (ToS, purchases) are anonymized (user_id=NULL) but retained for 8 years.';

-- ============================================================================
-- ROLLBACK (if needed)
-- ============================================================================
-- To rollback this migration:
--
-- 1. Re-add the deleted_at column:
--    ALTER TABLE public.auth_user_profiles ADD COLUMN deleted_at TIMESTAMPTZ;
--    CREATE INDEX idx_auth_user_profiles_deleted_at ON public.auth_user_profiles(deleted_at);
--
-- 2. Re-create the function (copy from 001_squashed_baseline.sql lines 1305-1340)
--
-- Note: The pseudonymize_user_account function is in 001_squashed_baseline.sql
-- ============================================================================
