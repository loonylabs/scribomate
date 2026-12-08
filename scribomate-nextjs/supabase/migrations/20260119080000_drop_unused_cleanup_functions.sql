-- ============================================================================
-- Migration: Drop unused cleanup SQL functions
-- Description: Remove cleanup functions that are now handled by Railway Cron
--              endpoints (/api/cron/cleanup-exports and /api/cron/cleanup-gdpr-data)
-- Date: 2026-01-19
-- Branch: fix/storage-cleanup-orphaned-files
-- ============================================================================
--
-- CONTEXT:
-- These functions were originally designed for pg_cron execution but pg_cron
-- cannot access Supabase Storage API. The cleanup logic has been moved to:
--
--   1. ExportStorageService (TypeScript) - Single source of truth for storage paths
--   2. /api/cron/cleanup-exports - Deletes expired exports (DB + Storage)
--   3. /api/cron/cleanup-gdpr-data - GDPR data retention (usage logs, IP addresses)
--
-- Railway Cron calls these endpoints daily, providing a centralized solution.
--
-- IMPORTANT: The following are KEPT:
--   - aud_deletion_log table (audit trail)
--   - ip_retention_extended / legal_hold flags (legal dispute support)
-- ============================================================================

-- Drop export cleanup function (replaced by ExportStorageService.deleteExpiredExports)
DROP FUNCTION IF EXISTS public.cleanup_expired_exports();

-- Drop usage logs cleanup functions (replaced by /api/cron/cleanup-gdpr-data)
DROP FUNCTION IF EXISTS public.cleanup_old_usage_logs();
DROP FUNCTION IF EXISTS public.cleanup_old_bill_usage_logs();

-- Drop IP address cleanup functions (replaced by /api/cron/cleanup-gdpr-data)
DROP FUNCTION IF EXISTS public.cleanup_tos_ip_addresses();
DROP FUNCTION IF EXISTS public.cleanup_purchase_ip_addresses();

-- Drop audit log cleanup function (replaced by /api/cron/cleanup-gdpr-data)
DROP FUNCTION IF EXISTS public.cleanup_old_deletion_logs();

-- ============================================================================
-- VERIFICATION: After applying this migration, run:
--   SELECT proname FROM pg_proc
--   WHERE proname LIKE 'cleanup%'
--   AND pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public');
-- Expected result: 0 rows
-- ============================================================================
