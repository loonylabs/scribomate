-- =============================================================================
-- Migration: Fix Vertex AI Pricing
-- =============================================================================
-- Corrects pricing to official Vertex AI rates (January 2026)
-- =============================================================================

UPDATE "public"."cfg_models"
SET
  capabilities = jsonb_set(
    capabilities,
    '{pricing}',
    '{"inputPerMillion": 0.30, "outputPerMillion": 2.50}'::jsonb
  ),
  quality_score = 5,
  cost_score = 7,
  updated_at = NOW()
WHERE model_name = 'gemini-2.5-flash' AND provider = 'vertex';

UPDATE "public"."cfg_models"
SET
  capabilities = jsonb_set(
    capabilities,
    '{pricing}',
    '{"inputPerMillion": 0.10, "outputPerMillion": 0.40}'::jsonb
  ),
  quality_score = 3,
  cost_score = 10,
  updated_at = NOW()
WHERE model_name = 'gemini-2.5-flash-lite' AND provider = 'vertex';

UPDATE "public"."cfg_models"
SET
  capabilities = jsonb_set(
    capabilities,
    '{pricing}',
    '{"inputPerMillion": 0.50, "outputPerMillion": 3.00}'::jsonb
  ),
  quality_score = 6,
  cost_score = 6,
  updated_at = NOW()
WHERE model_name = 'gemini-3-flash-preview' AND provider = 'vertex';

UPDATE "public"."cfg_models"
SET
  capabilities = jsonb_set(
    capabilities,
    '{pricing}',
    '{"inputPerMillion": 2.00, "outputPerMillion": 12.00}'::jsonb
  ),
  quality_score = 10,
  cost_score = 2,
  updated_at = NOW()
WHERE model_name = 'gemini-3-pro-preview' AND provider = 'vertex';
