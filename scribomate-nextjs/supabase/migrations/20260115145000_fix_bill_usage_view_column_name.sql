-- =============================================================================
-- Migration: Fix bill_usage_view column name
-- =============================================================================
-- Issue: The column was named 'model_family_resolved' but API expects 'model_family'
-- Fix: Rename the alias from 'model_family_resolved' to 'model_family'
-- =============================================================================

-- Must drop first because CREATE OR REPLACE cannot change column structure
DROP VIEW IF EXISTS bill_usage_view;

-- Recreate the view with correct column name
CREATE VIEW bill_usage_view
WITH (security_invoker = true)
AS SELECT
  l.id,
  l.user_id,
  l.book_id,
  l.operation_type,
  l.model_name,
  l.provider,
  l.endpoint,
  l.input_tokens,
  l.output_tokens,
  l.cost_dollars,
  l.credits_deducted,
  l.success,
  l.error_message,
  l.created_at,
  l.ledger_id,
  -- Fixed: renamed from 'model_family_resolved' to 'model_family' to match API expectations
  COALESCE(c.model_family, l.operation_type) AS model_family
FROM bill_usage_logs l
LEFT JOIN cfg_models c ON l.model_name = c.model_name;

-- Add comment for documentation
COMMENT ON VIEW bill_usage_view IS 'Usage logs enriched with model_family from cfg_models config. Falls back to operation_type if model not found.';
