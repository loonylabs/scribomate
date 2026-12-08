-- ============================================================================
-- Image models — Gemini 3 GA switch + EU-only hardening
-- ============================================================================
--
-- Context: Google announced GA for Nano Banana 2 (gemini-3.1-flash-image)
-- and Nano Banana Pro (gemini-3-pro-image) on 2026-05-28. The middleware
-- (@loonylabs/tti-middleware 1.13.0) routes both via the `global` Vertex
-- endpoint — EU regional endpoints are not (yet) available. Verified live
-- via scripts/mira-cards/test-eu-ga-endpoint.ts: all 8 EU regions reject
-- the GA model with 404 / "model not supported".
--
-- This migration:
--   1. Hides the two global-only Gemini 3 image models from non-admin
--      users by setting required_role='admin' and tier=NULL. Admins can
--      still pick them via the model selector; regular users are limited
--      to the EU-resident gemini-2.5-flash-image (standard tier).
--   2. Tightens the regionRotation on gemini-2.5-flash-image to EU-only:
--      removes us-central1 from the rotation, replaces the `global`
--      fallback with europe-west4, sets alwaysTryFallback=false. On total
--      EU quota exhaustion the job now fails (and credits are refunded)
--      instead of silently leaking to US/Global.
--
-- Non-destructive: no data loss, no breaking schema change. Re-runnable.
-- ============================================================================

-- 1) Admin-only for global-only Gemini 3 image models
UPDATE cfg_models
SET
  required_role = 'admin',
  tier          = NULL
WHERE model_name IN ('gemini-flash-image-2', 'gemini-pro-image');

-- 2) EU-only regionRotation for gemini-2.5-flash-image (standard tier)
UPDATE cfg_models
SET capabilities = jsonb_set(
  jsonb_set(
    jsonb_set(
      capabilities,
      '{regionRotation,regions}',
      '["europe-west4","europe-west1","europe-north1","europe-central2","europe-west8","europe-southwest1"]'::jsonb,
      true
    ),
    '{regionRotation,fallback}',
    '"europe-west4"'::jsonb,
    true
  ),
  '{regionRotation,alwaysTryFallback}',
  'false'::jsonb,
  true
)
WHERE model_name = 'gemini-2.5-flash-image';
