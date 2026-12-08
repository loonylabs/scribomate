-- =============================================================================
-- Migration 011: Temperature Presets for LLM Models
-- =============================================================================
--
-- PURPOSE:
-- Add standardized temperature presets to all LLM model capabilities.
-- This provides a DB-driven configuration for the 3-step creativity slider:
--   - balanced: 0.7 (default, consistent output)
--   - creative: 1.0 (more varied output)
--   - wild: 1.3 (maximum creativity)
--
-- BACKGROUND:
-- Previously, some budget models (flash, lite, haiku, mini) had default=0.5
-- which was inconsistent with the UI presets. This migration standardizes
-- all models to use the same preset values.
--
-- STRUCTURE:
-- capabilities.temperature now contains:
-- {
--   "default": 0.7,
--   "min": 0.0,
--   "max": 2.0,
--   "presets": {
--     "balanced": 0.7,
--     "creative": 1.0,
--     "wild": 1.3
--   }
-- }
-- =============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Add presets to all LLM models and normalize default to 0.7
-- -----------------------------------------------------------------------------

-- Update all LLM models with standardized temperature config including presets
UPDATE cfg_model_configs
SET capabilities = jsonb_set(
  jsonb_set(
    jsonb_set(
      capabilities,
      '{temperature,default}',
      '0.7'::jsonb
    ),
    '{temperature,presets}',
    '{
      "balanced": 0.7,
      "creative": 1.0,
      "wild": 1.3
    }'::jsonb
  ),
  '{temperature,min}',
  COALESCE(capabilities->'temperature'->'min', '0.0'::jsonb)
)
WHERE model_type = 'llm'
  AND capabilities ? 'temperature';

-- For LLM models that don't have temperature config yet, add complete config
UPDATE cfg_model_configs
SET capabilities = capabilities || '{
  "temperature": {
    "default": 0.7,
    "min": 0.0,
    "max": 2.0,
    "presets": {
      "balanced": 0.7,
      "creative": 1.0,
      "wild": 1.3
    }
  }
}'::jsonb
WHERE model_type = 'llm'
  AND NOT (capabilities ? 'temperature');

-- -----------------------------------------------------------------------------
-- STEP 2: Verify the migration
-- -----------------------------------------------------------------------------

-- This SELECT helps verify the migration worked (output visible in migration logs)
DO $$
DECLARE
  model_count INTEGER;
  preset_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO model_count
  FROM cfg_model_configs
  WHERE model_type = 'llm';

  SELECT COUNT(*) INTO preset_count
  FROM cfg_model_configs
  WHERE model_type = 'llm'
    AND capabilities->'temperature'->'presets' IS NOT NULL
    AND (capabilities->'temperature'->'presets'->>'balanced')::numeric = 0.7
    AND (capabilities->'temperature'->'presets'->>'creative')::numeric = 1.0
    AND (capabilities->'temperature'->'presets'->>'wild')::numeric = 1.3;

  IF model_count != preset_count THEN
    RAISE WARNING 'Temperature presets migration: % of % LLM models updated', preset_count, model_count;
  ELSE
    RAISE NOTICE 'Temperature presets migration: All % LLM models updated successfully', model_count;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- STEP 3: Update documentation comment
-- -----------------------------------------------------------------------------

COMMENT ON COLUMN cfg_model_configs.capabilities IS
'Type-specific capabilities INCLUDING PRICING AND TEMPERATURE PRESETS.
LLM: {
  temperature: {default, min, max, presets: {balanced, creative, wild}},
  streaming, tools, vision,
  pricing: {inputPerMillion, outputPerMillion}
}.
TTS: {voices[], pricing: {perCharacter}}.
T2Image: {resolutions[], pricing: {perImage}}';
