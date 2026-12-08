-- =============================================================================
-- Migration: Add Gemini 3 Pro Image model + update Flash Image pricing
-- =============================================================================
--
-- Changes:
-- 1. Update existing gemini-2.5-flash-image entry:
--    - Add middlewareModelId to capabilities (for explicit model selection)
--    - Correct pricing from 0.04 to 0.039 per image
-- 2. Insert new gemini-pro-image entry with premium pricing ($0.14/image)
-- =============================================================================

-- 1. Update existing Flash Image entry
UPDATE cfg_models
SET
  capabilities = jsonb_set(
    jsonb_set(
      capabilities,
      '{middlewareModelId}',
      '"gemini-flash-image"'
    ),
    '{pricing,perImage}',
    '0.039'
  ),
  updated_at = now()
WHERE model_name = 'gemini-2.5-flash-image'
  AND model_type = 't2image';

-- 2. Insert new Gemini 3 Pro Image entry
INSERT INTO cfg_models (
  model_name,
  model_family,
  provider,
  model_type,
  description,
  quality_score,
  speed_score,
  cost_score,
  active,
  required_role,
  capabilities,
  properties
) VALUES (
  'gemini-pro-image',
  'gemini-3',
  'google',
  't2image',
  'Gemini 3 Pro Image — premium quality image generation with character consistency and text rendering',
  10,  -- highest quality
  5,   -- slower than Flash
  3,   -- expensive
  true,
  'user',
  '{
    "middlewareModelId": "gemini-pro-image",
    "region": "global",
    "pricing": {
      "currency": "USD",
      "perImage": 0.14
    },
    "textToImage": true,
    "characterConsistency": true,
    "maxImagesPerRequest": 1,
    "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4"]
  }'::jsonb,
  '{
    "tier": "premium",
    "badges": ["premium", "4k", "text-rendering"],
    "displayName": "Gemini 3 Pro Image"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = now();
