-- =============================================================================
-- Migration: cfg_models — Tier-Spalte + display JSONB Big Bang Refactor
-- =============================================================================
-- Goal: One Tier world (cfg_models.tier) + clean separation of UI/Naming
-- (display JSONB) from technical capabilities (capabilities JSONB).
--
-- Replaces:
--   * SIMPLE_MODE_DEFAULTS (Code) → DB-Lookup via cfg_models.tier
--   * properties.tier (TTS/TTI) + scattered code constants (LLM)
--   * properties.{badges, descriptions, simpleMode, displayName, inactive,
--     useCase, actionName} + top-level description + top-level model_family
--   * properties.reasoning → capabilities.reasoning (technical, not UI)
--
-- Drops: properties, description, model_family (top-level)
-- Adds:  tier (TEXT, CHECK per model_type), display (JSONB)
--
-- Lifecycle pattern: model swap = UPDATE old SET active=false, tier=NULL
-- + INSERT new with same tier. Never DELETE (would break bill_usage_view
-- joins for historical usage records).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Drop dependent views (will be recreated at the end with new column refs)
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS bill_usage_view;
DROP VIEW IF EXISTS bill_usage_logs_enriched;
DROP VIEW IF EXISTS cfg_models_view;

-- Drop the family-only index too (column is going away)
DROP INDEX IF EXISTS idx_cfg_models_family;


-- ---------------------------------------------------------------------------
-- 2. Add new columns
-- ---------------------------------------------------------------------------
ALTER TABLE cfg_models ADD COLUMN tier TEXT;
ALTER TABLE cfg_models ADD COLUMN display JSONB NOT NULL DEFAULT '{}'::jsonb;


-- ---------------------------------------------------------------------------
-- 3. Migrate data: properties + description + model_family → display
--    All rows (active + inactive). jsonb_strip_nulls keeps display tidy.
-- ---------------------------------------------------------------------------
UPDATE cfg_models SET display = jsonb_strip_nulls(jsonb_build_object(
  'displayName',  properties->>'displayName',
  'modelFamily',  model_family,
  'description',  description,
  'descriptions', properties->'descriptions',
  'badges',       properties->'badges',
  'simpleMode',   properties->'simpleMode',
  'inactive',     properties->'inactive',
  'useCase',      properties->'useCase',
  'actionName',   properties->'actionName'
));


-- ---------------------------------------------------------------------------
-- 4. Migrate properties.reasoning → capabilities.reasoning (technical fact)
-- ---------------------------------------------------------------------------
UPDATE cfg_models
SET capabilities = capabilities || jsonb_build_object('reasoning', properties->'reasoning')
WHERE properties ? 'reasoning';


-- ---------------------------------------------------------------------------
-- 5. Populate tier
--    TTS + TTI: copy from properties.tier
--    LLM: set explicitly for the three active models
-- ---------------------------------------------------------------------------
UPDATE cfg_models
SET tier = properties->>'tier'
WHERE model_type IN ('tts', 't2image')
  AND properties ? 'tier';

UPDATE cfg_models SET tier = 'superBudget' WHERE model_name = 'gemini-3.1-flash-lite-preview';
UPDATE cfg_models SET tier = 'allround'    WHERE model_name = 'gemini-3-flash-preview';
UPDATE cfg_models SET tier = 'premium'     WHERE model_name = 'gemini-3.1-pro-preview';


-- ---------------------------------------------------------------------------
-- 6. LLM shortNames for the three active models
-- ---------------------------------------------------------------------------
UPDATE cfg_models
SET display = display || '{"shortName": "Flash Lite"}'::jsonb
WHERE model_name = 'gemini-3.1-flash-lite-preview';

UPDATE cfg_models
SET display = display || '{"shortName": "Flash"}'::jsonb
WHERE model_name = 'gemini-3-flash-preview';

UPDATE cfg_models
SET display = display || '{"shortName": "Pro"}'::jsonb
WHERE model_name = 'gemini-3.1-pro-preview';


-- ---------------------------------------------------------------------------
-- 7. Drop legacy columns
-- ---------------------------------------------------------------------------
ALTER TABLE cfg_models DROP COLUMN properties;
ALTER TABLE cfg_models DROP COLUMN description;
ALTER TABLE cfg_models DROP COLUMN model_family;


-- NOTE: Constraints (CHECK + UNIQUE INDEX) are added in the follow-up
-- migration 20260509100100_cfg_models_legacy_cleanup_and_constraints.sql,
-- because they require the legacy-TTS deactivation + stray-tier cleanup
-- to have run first (otherwise the constraint creation fails on existing
-- rows from the pre-tier era).


-- ---------------------------------------------------------------------------
-- 8. Recreate views — model_family now lives in display->>'modelFamily'
-- ---------------------------------------------------------------------------

-- bill_usage_view: identical shape, model_family from display JSONB.
-- security_invoker=true so the view honors the caller's RLS on bill_usage_logs
-- (Supabase best practice; matches the pre-refactor definition).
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
  l.module,
  l.action,
  l.actor
FROM bill_usage_logs l
LEFT JOIN cfg_models c ON l.model_name::text = c.model_name::text;

-- bill_usage_logs_enriched: same shape as before with duration_ms + meta.
-- security_invoker=true (caller's RLS).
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
  l.module,
  l.action,
  l.actor
FROM bill_usage_logs l
LEFT JOIN cfg_models c ON l.model_name::text = c.model_name::text;

-- cfg_models_view: replace properties + model_family with display + tier.
-- security_invoker=true (caller's RLS — cfg_models has a public-read policy
-- but we still respect the caller principal).
CREATE VIEW cfg_models_view
WITH (security_invoker = true)
AS
SELECT
  model_name,
  provider,
  display->>'modelFamily' AS model_family,
  model_type,
  active,
  tier,
  quality_score,
  speed_score,
  cost_score,
  required_role,
  capabilities,
  display
FROM cfg_models
WHERE active = true
ORDER BY provider, display->>'modelFamily', model_name;
