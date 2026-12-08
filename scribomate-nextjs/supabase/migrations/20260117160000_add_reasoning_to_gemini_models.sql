-- Migration: Add reasoning: true to all Gemini 2.5+ models
-- These models support thinking/reasoning via thinkingConfig parameter
--
-- Affected models:
--   - gemini-2.5-flash-lite (id=5)
--   - coding/gemini-2.5-flash@europe-central2 (id=10)
--   - vertex/gemini-2.5-flash-lite@europe-central2 (id=11)
--   - vertex/gemini-3-flash-preview (id=15)

-- Update gemini-2.5-flash-lite (direct Google API)
UPDATE cfg_models
SET properties = jsonb_set(
  COALESCE(properties::jsonb, '{}'::jsonb),
  '{reasoning}',
  'true'::jsonb
)
WHERE model_name = 'gemini-2.5-flash-lite';

-- Update coding/gemini-2.5-flash (Requesty via Coding)
UPDATE cfg_models
SET properties = jsonb_set(
  COALESCE(properties::jsonb, '{}'::jsonb),
  '{reasoning}',
  'true'::jsonb
)
WHERE model_name = 'coding/gemini-2.5-flash@europe-central2';

-- Update vertex/gemini-2.5-flash-lite (Requesty via Vertex EU)
UPDATE cfg_models
SET properties = jsonb_set(
  COALESCE(properties::jsonb, '{}'::jsonb),
  '{reasoning}',
  'true'::jsonb
)
WHERE model_name = 'vertex/gemini-2.5-flash-lite@europe-central2';

-- Update vertex/gemini-3-flash-preview (Requesty via Vertex)
UPDATE cfg_models
SET properties = jsonb_set(
  COALESCE(properties::jsonb, '{}'::jsonb),
  '{reasoning}',
  'true'::jsonb
)
WHERE model_name = 'vertex/gemini-3-flash-preview';

-- Verify the updates
-- SELECT model_name, properties FROM cfg_models WHERE model_name LIKE '%gemini%';
