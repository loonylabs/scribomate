-- ========================================
-- Migration 017: Add quota tracking fields to sys_export_jobs
-- Purpose: Track credits and costs for TTS exports
-- Created: 2026-01-07
-- ========================================

-- ========================================
-- 1. Add credits_deducted column
-- ========================================
ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS credits_deducted INTEGER DEFAULT 0;

COMMENT ON COLUMN public.sys_export_jobs.credits_deducted IS
  'Number of credits deducted for this export job (TTS, future: other billable exports)';

-- ========================================
-- 2. Add cost_dollars column
-- ========================================
ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS cost_dollars DECIMAL(10,6) DEFAULT 0;

COMMENT ON COLUMN public.sys_export_jobs.cost_dollars IS
  'Cost in USD for this export job (for billing audit trail)';

-- ========================================
-- Migration Complete
-- ========================================

-- Verification:
-- SELECT column_name, data_type, column_default
-- FROM information_schema.columns
-- WHERE table_name = 'sys_export_jobs'
-- AND column_name IN ('credits_deducted', 'cost_dollars');
