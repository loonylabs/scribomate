-- =============================================================================
-- Migration: Add regionRotation config to LLM Vertex models capabilities
-- =============================================================================
--
-- Adds region rotation to all active non-preview Vertex AI LLM models.
-- On 429 quota errors, the llm-middleware rotates through EU regions
-- before falling back to global endpoint.
--
-- Preview models (gemini-3-*-preview) are excluded because they require
-- the global endpoint — the middleware auto-skips rotation for them.
--
-- Mirrors the TTI region rotation pattern from:
--   20260219100000_add_tti_region_rotation_to_cfg_models.sql
--
-- @see RegionRotationConfigDB in model-config.types.ts
-- =============================================================================

-- Add regionRotation to all active non-preview Vertex AI LLM models
-- Priority: EU regions first → US fallback → global as last resort
UPDATE cfg_models
SET
  capabilities = jsonb_set(
    capabilities,
    '{regionRotation}',
    '{
      "regions": [
        "europe-west4",
        "europe-west1",
        "europe-north1",
        "europe-central2",
        "europe-west8",
        "europe-southwest1",
        "us-central1"
      ],
      "fallback": "global",
      "alwaysTryFallback": true
    }'::jsonb
  ),
  updated_at = now()
WHERE model_type = 'llm'
  AND provider = 'vertex'
  AND active = true
  AND model_name NOT LIKE '%-preview';

-- NOTE: Preview models (gemini-3-flash-preview, gemini-3-pro-preview) are excluded.
-- The middleware auto-uses global endpoint for preview models and skips rotation.
