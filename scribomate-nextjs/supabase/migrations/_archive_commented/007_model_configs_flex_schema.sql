-- ============================================================================
-- Migration: Flexible Model Config Schema (Perfect Target Schema)
-- Version: 007
-- Date: 2025-12-28
--
-- Purpose:
-- 1. Add model_type column for multi-modal support (LLM, TTS, T2Image, STT, Embedding)
-- 2. Add capabilities JSONB for ALL type-specific features INCLUDING PRICING
-- 3. Remove LLM-specific cost columns (migrate to capabilities.pricing)
-- 4. Keep properties JSONB for UI/presentation data (badges, simpleMode)
--
-- Perfect Target Schema:
-- - GENERIC columns: id, model_name, model_family, provider, model_type, active,
--                    description, quality_score, speed_score, cost_score,
--                    capabilities, properties, created_at, updated_at
-- - TYPE-SPECIFIC data: ALL in capabilities JSONB including pricing
--
-- LLM capabilities: { temperature, streaming, tools, vision, pricing: {inputPerMillion, outputPerMillion} }
-- TTS capabilities: { voices[], languages[], pricing: {perCharacter} }
-- T2Image capabilities: { resolutions[], styles[], pricing: {perImage} }
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Add model_type column
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_model_configs
ADD COLUMN IF NOT EXISTS model_type VARCHAR(20) NOT NULL DEFAULT 'llm';

-- Add CHECK constraint for valid model types
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_model_type') THEN
    ALTER TABLE cfg_model_configs
    ADD CONSTRAINT chk_model_type CHECK (model_type IN ('llm', 'tts', 't2image', 'stt', 'embedding', 'i2image'));
  END IF;
END$$;

COMMENT ON COLUMN cfg_model_configs.model_type IS 'Model type: llm (text generation), tts (text-to-speech), t2image (text-to-image), stt (speech-to-text), embedding (vector embeddings), i2image (image-to-image)';

-- -----------------------------------------------------------------------------
-- STEP 2: Add capabilities JSONB column
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_model_configs
ADD COLUMN IF NOT EXISTS capabilities JSONB DEFAULT '{}';

COMMENT ON COLUMN cfg_model_configs.capabilities IS 'Type-specific capabilities INCLUDING PRICING. LLM: {temperature:{default,min,max}, streaming, tools, vision, pricing:{inputPerMillion,outputPerMillion}}. TTS: {voices[], pricing:{perCharacter}}. T2Image: {resolutions[], pricing:{perImage}}';

-- -----------------------------------------------------------------------------
-- STEP 3: Update provider constraint to include future providers
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_model_configs
DROP CONSTRAINT IF EXISTS cfg_model_configs_provider_check;

ALTER TABLE cfg_model_configs
ADD CONSTRAINT cfg_model_configs_provider_check
CHECK (provider IN (
  'anthropic', 'google', 'openai', 'ollama', 'requesty',
  'azure', 'bedrock', 'vertex',
  'elevenlabs', 'playht', 'stability', 'midjourney', 'replicate'
));

-- -----------------------------------------------------------------------------
-- STEP 4: Create index for model_type
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_cfg_model_configs_type
ON cfg_model_configs(model_type) WHERE active = true;

-- -----------------------------------------------------------------------------
-- STEP 5: Migrate existing cost columns to capabilities.pricing
-- -----------------------------------------------------------------------------

-- Migrate pricing data from old columns to capabilities JSONB
UPDATE cfg_model_configs
SET capabilities = COALESCE(capabilities, '{}'::jsonb) || jsonb_build_object(
  'pricing', jsonb_build_object(
    'inputPerMillion', cost_per_million_input_tokens,
    'outputPerMillion', cost_per_million_output_tokens
  )
)
WHERE model_type = 'llm'
  AND (capabilities->'pricing' IS NULL OR capabilities->'pricing' = 'null'::jsonb);

-- -----------------------------------------------------------------------------
-- STEP 6: Set LLM capabilities (temperature, streaming, tools)
-- -----------------------------------------------------------------------------

-- Add temperature config to all LLMs that don't have it
UPDATE cfg_model_configs
SET capabilities = capabilities || jsonb_build_object(
  'temperature', jsonb_build_object(
    'default', 0.7,
    'min', 0.0,
    'max', 2.0
  ),
  'streaming', true,
  'tools', false
)
WHERE model_type = 'llm'
  AND (capabilities->'temperature' IS NULL OR capabilities->'temperature' = 'null'::jsonb);

-- Claude models: Enable tools and reasoning mode support
UPDATE cfg_model_configs
SET capabilities = capabilities || jsonb_build_object(
  'tools', true,
  'extendedThinking', true
)
WHERE model_name LIKE '%claude%' AND model_type = 'llm';

-- Gemini models: Enable tools and vision
UPDATE cfg_model_configs
SET capabilities = capabilities || jsonb_build_object(
  'tools', true,
  'vision', true
)
WHERE model_name LIKE '%gemini%' AND model_type = 'llm';

-- GPT models: Enable tools
UPDATE cfg_model_configs
SET capabilities = capabilities || jsonb_build_object(
  'tools', true
)
WHERE (model_name LIKE '%gpt%' OR model_name LIKE '%openai%') AND model_type = 'llm';

-- Fast/budget models: lower default temp for consistency
UPDATE cfg_model_configs
SET capabilities = jsonb_set(capabilities, '{temperature,default}', '0.5'::jsonb)
WHERE model_type = 'llm'
  AND (model_name LIKE '%flash%' OR model_name LIKE '%lite%' OR model_name LIKE '%haiku%' OR model_name LIKE '%mini%');

-- Pro/premium models: standard temp
UPDATE cfg_model_configs
SET capabilities = jsonb_set(capabilities, '{temperature,default}', '0.7'::jsonb)
WHERE model_type = 'llm'
  AND (model_name LIKE '%pro%' OR model_name LIKE '%sonnet%' OR model_name LIKE '%5.1%');

-- -----------------------------------------------------------------------------
-- STEP 7: Drop legacy cost columns (they are now in capabilities.pricing)
-- -----------------------------------------------------------------------------

-- First, drop any views that depend on these columns
DROP VIEW IF EXISTS v_llm_models;

-- Drop the old cost columns
ALTER TABLE cfg_model_configs
DROP COLUMN IF EXISTS cost_per_million_input_tokens;

ALTER TABLE cfg_model_configs
DROP COLUMN IF EXISTS cost_per_million_output_tokens;

-- -----------------------------------------------------------------------------
-- STEP 8: Add documentation comments
-- -----------------------------------------------------------------------------

COMMENT ON TABLE cfg_model_configs IS 'Configuration for all AI models (LLM, TTS, T2Image, etc.). Generic columns only. All type-specific data (including pricing) is in capabilities JSONB.';

COMMENT ON COLUMN cfg_model_configs.properties IS 'UI/presentation properties: {reasoning (bool), badges (string[]), simpleMode ({order})}. NOT for technical capabilities.';

-- -----------------------------------------------------------------------------
-- STEP 9: Create helper view for LLM models with flattened fields
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_llm_models AS
SELECT
  id,
  model_name,
  model_family,
  provider,
  description,
  quality_score,
  speed_score,
  cost_score,
  active,
  model_type,
  -- Pricing from capabilities
  (capabilities->'pricing'->>'inputPerMillion')::numeric AS cost_per_million_input,
  (capabilities->'pricing'->>'outputPerMillion')::numeric AS cost_per_million_output,
  -- Temperature config
  (capabilities->'temperature'->>'default')::numeric AS temperature_default,
  (capabilities->'temperature'->>'min')::numeric AS temperature_min,
  (capabilities->'temperature'->>'max')::numeric AS temperature_max,
  -- Other capabilities
  COALESCE((capabilities->>'streaming')::boolean, false) AS supports_streaming,
  COALESCE((capabilities->>'tools')::boolean, false) AS supports_tools,
  COALESCE((capabilities->>'vision')::boolean, false) AS supports_vision,
  COALESCE((capabilities->>'extendedThinking')::boolean, false) AS supports_extended_thinking,
  -- Full JSONB for flexibility
  capabilities,
  properties,
  created_at,
  updated_at
FROM cfg_model_configs
WHERE model_type = 'llm' AND active = true;

COMMENT ON VIEW v_llm_models IS 'Convenience view for LLM models with flattened pricing, temperature and capability fields';

GRANT SELECT ON v_llm_models TO anon, authenticated;
