-- =============================================================================
-- Migration: Fix regionRotation for active Vertex LLM models
-- =============================================================================
-- The `@loonylabs/llm-middleware` `RegionRotationConfig` schema requires at
-- least one entry in `regions[]` (it throws "regions must contain at least
-- one region" otherwise — and rejects an empty list outright).
--
-- Pre-refactor we got away with `{regions: [], fallback: "global"}` for
-- gemini-3.1-flash-lite-preview because the active code-path simply did
-- not feed that config through (the `!rotation.regions.length` guard in
-- `getLLMRegionRotation` returned null and the library kept its default
-- provider). Once we fixed that guard to honor fallback-only configs, the
-- middleware's own validator caught the empty list.
--
-- Verified via `scripts/test-vertex-flash-lite-ga.ts`:
--   * `gemini-3.1-flash-lite` (GA) and `gemini-3.1-flash-lite-preview`
--     return 200 on `locations/global` — and 404 on every regional endpoint
--     (us-central1, europe-west4, europe-west1).
--   * `gemini-3-flash-preview` and `gemini-3.1-pro-preview` also work on
--     global (multi-region with global access).
--
-- Setting `regions: ['global']` makes the library use the global endpoint
-- as primary. Suboptimal vs. region-locked EU inference for Pro/Flash, but
-- it unblocks the GA model (only available globally) without a per-model
-- rotation refactor. A later step can re-introduce EU regions for models
-- that support them.
-- =============================================================================

UPDATE cfg_models
SET capabilities = jsonb_set(
  capabilities,
  '{regionRotation}',
  '{"regions": ["global"], "fallback": "global", "alwaysTryFallback": false}'::jsonb
),
    updated_at = now()
WHERE model_type = 'llm'
  AND provider  = 'vertex'
  AND active    = true;
