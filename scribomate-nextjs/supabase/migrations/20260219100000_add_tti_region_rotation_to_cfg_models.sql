-- =============================================================================
-- Migration: Add regionRotation config to TTI model capabilities (R7)
-- =============================================================================
--
-- Moves hardcoded TTI region rotation from ttiService.ts into cfg_models
-- capabilities JSONB. Consistent with LLM-side DB-driven config.
--
-- The middleware auto-disables rotation for global-only models (gemini-pro-image),
-- so only the Flash model needs explicit rotation config.
--
-- @see 02_REFACTORING_LIST.md (internal wiki, not published) — R7
-- =============================================================================

-- Add regionRotation to gemini-2.5-flash-image capabilities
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
WHERE model_name = 'gemini-2.5-flash-image'
  AND model_type = 't2image';

-- NOTE: gemini-pro-image (region=global) does NOT need regionRotation.
-- The middleware auto-skips rotation when getEffectiveRegion() returns 'global'.
