-- ========================================
-- Migration 021: Extend export retention to 6 months
-- Purpose: Change expires_at DEFAULT from 30 days to 180 days
-- Created: 2026-01-07
-- Story: ER01 Export-Retention Foundation
-- ========================================

-- Note: This migration only affects NEW exports.
-- Existing exports retain their original expires_at value.

-- ========================================
-- 1. Alter DEFAULT for expires_at column
-- ========================================

ALTER TABLE public.sys_export_jobs
ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '180 days');

-- ========================================
-- 2. Update column comment
-- ========================================

COMMENT ON COLUMN public.sys_export_jobs.expires_at IS
  'When this job record and associated storage files should be deleted (default: 180 days / 6 months after creation)';

-- ========================================
-- Migration Complete
-- ========================================

-- Verification query:
-- SELECT column_default FROM information_schema.columns
-- WHERE table_name = 'sys_export_jobs' AND column_name = 'expires_at';
-- Expected: (now() + '180 days'::interval)

-- Note: Storage file cleanup is handled by:
-- 1. EntityCascadeService.deleteUserData() for account deletion
-- 2. pg_cron cleanup job for expired exports (future enhancement)
