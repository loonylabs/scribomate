-- =============================================================================
-- Migration: expose cfg_models.tier on the usage views
-- =============================================================================
-- Goal: the /settings/usage page must show the user-facing tier
-- (Preiswert / Allround / Premium) instead of the raw model family
-- (kimi-k2.5, gemini-3.5-flash, …). The frontend can only map tier → label,
-- so the views now carry `model_tier`.
--
-- `model_tier` is the LIVE tier of the model row (cfg_models.tier). Retired
-- models (lifecycle rule #10: active=false, tier=NULL) therefore surface as
-- NULL — the frontend renders an empty cell for those, so no historical raw
-- model name ever leaks.
--
-- Shape change is purely additive (one new column). security_invoker=true is
-- preserved. Column list is otherwise identical to 20260509100001.
-- =============================================================================

DROP VIEW IF EXISTS bill_usage_view;
DROP VIEW IF EXISTS bill_usage_logs_enriched;

CREATE VIEW bill_usage_view
WITH (security_invoker = true)
AS
SELECT
  l.id,
  l.user_id,
  l.book_id,
  l.operation_type,
  l.model_name,
  l.provider,
  l.endpoint,
  l.input_tokens,
  l.output_tokens,
  l.reasoning_tokens,
  l.cache_read_tokens,
  l.cost_dollars,
  l.credits_deducted,
  l.success,
  l.error_message,
  l.created_at,
  l.ledger_id,
  COALESCE(c.display->>'modelFamily', l.operation_type) AS model_family,
  c.tier AS model_tier,
  l.module,
  l.action,
  l.actor
FROM bill_usage_logs l
LEFT JOIN cfg_models c ON l.model_name::text = c.model_name::text;

CREATE VIEW bill_usage_logs_enriched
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
  l.reasoning_tokens,
  l.cache_read_tokens,
  l.cost_dollars,
  l.credits_deducted,
  l.duration_ms,
  l.success,
  l.error_message,
  l.meta,
  l.ledger_id,
  l.created_at,
  COALESCE(c.display->>'modelFamily', l.operation_type) AS model_family,
  c.tier AS model_tier,
  l.module,
  l.action,
  l.actor
FROM bill_usage_logs l
LEFT JOIN cfg_models c ON l.model_name::text = c.model_name::text;
