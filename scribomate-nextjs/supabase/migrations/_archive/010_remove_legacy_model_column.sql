-- Migration: 010_remove_legacy_model_column.sql
-- Purpose: Remove legacy 'model' column from usage_logs table
-- Date: 2025-11-20
--
-- Context:
-- - The 'model' column was created in migration 001 as a simple TEXT field
-- - It was replaced by 'model_name' (VARCHAR(255)) in migration 003
-- - The migration 003 migrated all data: UPDATE usage_logs SET model_name = model
-- - The 'model' column is now unused and has no active values
-- - All code uses 'model_name' for model identification
-- - 'model_name' links to model_costs.model_name for pricing lookups
--
-- Changes:
-- 1. Drop the legacy 'model' column

-- ============================================================================
-- STEP 1: Drop legacy model column from usage_logs
-- ============================================================================

ALTER TABLE public.usage_logs
  DROP COLUMN IF EXISTS model;

-- ============================================================================
-- STEP 2: Documentation
-- ============================================================================

-- BACKWARD COMPATIBILITY:
-- - This is a cleanup operation removing unused legacy column
-- - All active code uses 'model_name' (VARCHAR(255)) instead
-- - No data loss: 'model' was already migrated to 'model_name' in migration 003
--
-- ACTIVE COLUMN:
-- - model_name: VARCHAR(255) - stores AI model identifier (e.g., 'claude-sonnet-4-5-20250902')
--   Links to model_costs(model_name) for pricing configuration
