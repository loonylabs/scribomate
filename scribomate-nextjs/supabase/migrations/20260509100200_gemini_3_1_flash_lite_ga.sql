-- =============================================================================
-- Migration: GA model swap — gemini-3.1-flash-lite-preview → gemini-3.1-flash-lite
-- =============================================================================
-- Google announced 2026-05-09 that the preview model will be deactivated on
-- 2026-05-25 and the GA version (`gemini-3.1-flash-lite`) is generally
-- available. This migration is the first real test of the lifecycle pattern
-- introduced by 20260509100000 + 20260509100100:
--
--   1. INSERT new model with the same `tier` (superBudget), capabilities,
--      and display payload as the preview row.
--   2. Deactivate the preview row + release its tier slot.
--
-- Code diff: zero. The unique index `cfg_models_tier_active_uniq` swaps the
-- (model_type='llm', tier='superBudget') slot from the preview to the GA
-- name automatically. All callers that resolve via tier
-- (`ModelConfigService.getDefaultModelForTier`, `resolveModelForUseCase`)
-- pick up the new model name on the next cache refresh.
-- =============================================================================


-- IMPORTANT order: free the tier slot FIRST (so the INSERT below doesn't
-- collide with the partial unique index `cfg_models_tier_active_uniq`),
-- then INSERT the new GA row.

-- 1. Deactivate preview + release the tier slot. Row stays so historical
--    bill_usage_logs joins keep working.
UPDATE cfg_models
SET active = false, tier = NULL, updated_at = now()
WHERE model_name = 'gemini-3.1-flash-lite-preview';


-- 2. INSERT GA model. Display gets the localized GA descriptions
--    (no "Preview" wording).
INSERT INTO cfg_models (
  model_name, provider, active, tier,
  quality_score, speed_score, cost_score,
  model_type, required_role, capabilities, display
)
SELECT
  'gemini-3.1-flash-lite',
  provider, true, 'superBudget',
  quality_score, speed_score, cost_score,
  model_type, required_role,
  capabilities,
  display
    || '{"shortName": "Flash Lite"}'::jsonb
    || jsonb_build_object(
         'descriptions', jsonb_build_object(
           'en', 'Ultra-fast and cost-efficient — ideal for simple tasks',
           'de', 'Ultra-schnell & günstig — ideal für einfache Aufgaben'
         )
       )
FROM cfg_models
WHERE model_name = 'gemini-3.1-flash-lite-preview'
ON CONFLICT (model_name) DO NOTHING;
