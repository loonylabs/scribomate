-- ============================================================================
-- Migration: Add imagen-capability model to cfg_models
-- Version: 20260324100000
-- Date: 2026-03-24
--
-- Purpose:
-- Register Vertex AI imagen-3.0-capability-001 (imagen-capability) as a
-- t2image model. This is the ONLY model supporting mask-based inpainting
-- (editWithImagen via tti-middleware v1.10.0).
--
-- Capabilities:
-- - imageEditing: true (inpainting-insert, inpainting-remove, background-swap, outpainting)
-- - textToImage: false (dedicated editing model, not text-to-image)
-- - characterConsistency: false
--
-- Supported EU regions: europe-west1, europe-west3, europe-west4, europe-west9
--
-- Related: feat/tti-masking-integration
-- ============================================================================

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
  capabilities,
  properties
) VALUES (
  'imagen-capability',
  'imagen-capability',
  'vertex',
  't2image',
  'Imagen 3 Capability model via Vertex AI — mask-based inpainting and image editing. Supports inpainting-insert, inpainting-remove, background-swap, and outpainting operations.',
  8,   -- Good quality for editing tasks
  7,   -- Moderate speed
  6,   -- Mid-range pricing
  true,
  '{
    "textToImage": false,
    "characterConsistency": false,
    "imageEditing": true,
    "maxImagesPerRequest": 4,
    "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4"],
    "supportedEditModes": ["inpainting-insert", "inpainting-remove", "background-swap", "outpainting"],
    "middlewareModelId": "imagen-capability",
    "regions": ["europe-west1", "europe-west3", "europe-west4", "europe-west9"],
    "pricing": {
      "perImage": 0.04,
      "currency": "USD"
    }
  }'::jsonb,
  '{
    "badges": ["editing", "inpainting"],
    "displayName": "Imagen Capability",
    "tier": "standard",
    "useCase": "image-editing"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties   = EXCLUDED.properties,
  description  = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score  = EXCLUDED.speed_score,
  cost_score   = EXCLUDED.cost_score,
  active       = EXCLUDED.active,
  updated_at   = NOW();

-- -----------------------------------------------------------------------------
-- Verification Query (uncomment to test locally)
-- -----------------------------------------------------------------------------

-- SELECT model_name, provider, model_type, active,
--        capabilities->'imageEditing'     AS image_editing,
--        capabilities->'middlewareModelId' AS middleware_id,
--        capabilities->'pricing'           AS pricing,
--        properties->'displayName'         AS display_name
-- FROM cfg_models WHERE model_name = 'imagen-capability';
