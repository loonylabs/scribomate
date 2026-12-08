-- ============================================================================
-- Migration: bill_usage_logs_enriched View
-- Date: 2025-12-22
--
-- Creates an enriched view of bill_usage_logs that joins with cfg_model_configs
-- to include model_family for grouping and filtering.
-- ============================================================================

-- Create enriched view with model_family from cfg_model_configs
-- SECURITY INVOKER ensures RLS policies from bill_usage_logs are respected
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
  -- Enriched field from cfg_model_configs
  COALESCE(c.model_family, 'unknown') AS model_family
FROM public.bill_usage_logs l
LEFT JOIN public.cfg_model_configs c ON l.model_name = c.model_name;

-- Grant access to the view
GRANT SELECT ON public.bill_usage_logs_enriched TO anon, authenticated;

-- Enable RLS on the view (inherits from base table, but we add explicit policy)
-- Note: Views inherit RLS from underlying tables, but for clarity we document this
COMMENT ON VIEW public.bill_usage_logs_enriched IS
  'Enriched usage logs with model_family from cfg_model_configs. RLS inherited from bill_usage_logs.';
