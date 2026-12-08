-- ============================================================================
-- Migration: Fix bill_usage_logs_enriched View + Cleanup
-- Date: 2026-01-07
--
-- 1. Updates the enriched view to use operation_type as fallback for model_family
--    when model_name is NULL or not found in cfg_model_configs.
--
--    Before: Non-LLM operations (pdf_export, etc.) showed 'unknown' for model_family
--    After: Non-LLM operations show their operation_type (e.g., 'pdf_export') as model_family
--
-- 2. Drops unused v_llm_models view (created in 007, never used in code)
--    - Wrong naming convention (v_ instead of domain prefix)
--    - Missing security_invoker (unrestricted RLS bypass)
--    - Code reads directly from cfg_model_configs
-- ============================================================================

-- -----------------------------------------------------------------------------
-- PART 1: Fix bill_usage_logs_enriched view
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.bill_usage_logs_enriched
WITH (security_invoker = true)
AS
SELECT
  l.id,
  l.user_id,
  l.book_id,
  l.provider,
  l.endpoint,
  l.operation_type,
  l.model_name,
  l.input_tokens,
  l.output_tokens,
  l.cost_dollars,
  l.credits_deducted,
  l.duration_ms,
  l.success,
  l.error_message,
  l.meta,
  l.ledger_id,
  l.created_at,
  -- Enriched field: Use model_family from cfg_model_configs if available,
  -- otherwise fall back to operation_type for non-LLM operations
  COALESCE(c.model_family, l.operation_type) AS model_family
FROM public.bill_usage_logs l
LEFT JOIN public.cfg_model_configs c ON l.model_name = c.model_name;

-- Re-grant access (may already exist, but ensures consistency)
GRANT SELECT ON public.bill_usage_logs_enriched TO anon, authenticated;

-- Update comment
COMMENT ON VIEW public.bill_usage_logs_enriched IS
  'Enriched usage logs with model_family from cfg_model_configs. Falls back to operation_type for non-LLM operations. RLS inherited from bill_usage_logs.';

-- -----------------------------------------------------------------------------
-- PART 2: Drop unused v_llm_models view
-- -----------------------------------------------------------------------------

-- This view was created in 007_model_configs_flex_schema.sql but:
-- - Is not used anywhere in the codebase (0 references in src/)
-- - Uses wrong naming convention (v_ instead of cfg_view_)
-- - Missing security_invoker = true (RLS bypass risk)
-- - Redundant: code reads directly from cfg_model_configs with filters

DROP VIEW IF EXISTS v_llm_models;
