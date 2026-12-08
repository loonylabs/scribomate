-- =============================================================================
-- Migration: cfg_models — Legacy cleanup + tier constraints
-- =============================================================================
-- Builds on 20260509100000_cfg_models_tier_and_display_refactor.sql which
-- added the tier + display columns and migrated data, but deferred the
-- CHECK constraint and the UNIQUE INDEX. Reason: applying them upfront
-- failed on legacy data (multiple active TTS models per tier; one inactive
-- t2image row with a tier value outside the allowed set for that type).
--
-- This migration:
--   1. Releases the tier slot of legacy/inactive rows
--   2. Deactivates legacy TTS models (everything except the active one)
--   3. Then adds the CHECK constraint and the UNIQUE INDEX
--
-- After this runs, every active row holds exactly one (model_type, tier)
-- slot, and no row violates the per-type tier vocabulary.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- 1. Deactivate legacy TTS models. All Gemini style variants (Fairytale,
--    Kinderbuch, Natural, Romance, Young Adult), Chirp3, Neural2, Standard,
--    Inworld, Fish Audio, EdenAI/ElevenLabs, EdenAI/OpenAI all carry the
--    code-side display.inactive=true marker today. Make the DB match:
--    set active=false and release the tier slot.
--
--    Only gemini-3.1-flash-tts-preview stays active with tier='premium'.
-- ---------------------------------------------------------------------------
UPDATE cfg_models
SET active = false, tier = NULL, updated_at = now()
WHERE model_type = 'tts'
  AND model_name <> 'gemini-3.1-flash-tts-preview'
  AND active = true;


-- ---------------------------------------------------------------------------
-- 2. Lifecycle convention: inactive rows must release their tier slot.
--    Catches everything not handled above — the stray t2image
--    'gemini-pro-image' (tier='premium', outside vocabulary), legacy
--    inactive 'imagen-capability' (tier='standard'), 'google/tts-studio'
--    (tier='premium'), and any future row that was deactivated before
--    this convention was enforced.
-- ---------------------------------------------------------------------------
UPDATE cfg_models
SET tier = NULL, updated_at = now()
WHERE active = false
  AND tier IS NOT NULL;

-- 2b. Fresh-database replay (added 2026-12-07). On a database built from the
--     migrations alone, 'gemini-pro-image' (tier 'premium', from 20260217120000)
--     and 'imagen-capability' (tier 'standard', from 20260324110000; collides with
--     'gemini-2.5-flash-image') are still ACTIVE: no migration ever deactivated
--     them — the hosted database had them deactivated by hand before this ran.
--     Without this step, step 3 fails with chk_tier_per_model_type (23514) on a
--     fresh `supabase start`. A no-op wherever both rows are already inactive.
UPDATE cfg_models
SET active = false, tier = NULL, updated_at = now()
WHERE model_name IN ('gemini-pro-image', 'imagen-capability')
  AND active = true;


-- ---------------------------------------------------------------------------
-- 3. CHECK constraint: tier vocabulary per model_type
-- ---------------------------------------------------------------------------
ALTER TABLE cfg_models ADD CONSTRAINT chk_tier_per_model_type CHECK (
  tier IS NULL OR
  (model_type = 'llm'     AND tier IN ('superBudget', 'allround', 'premium')) OR
  (model_type = 'tts'     AND tier IN ('budget', 'standard', 'high', 'premium')) OR
  (model_type = 't2image' AND tier IN ('standard', 'enhanced'))
);


-- ---------------------------------------------------------------------------
-- 4. Unique index: one active model per (model_type, tier)
--
--    Inactive rows can keep model_name (historical bill_usage joins) but
--    must release the tier (tier = NULL) so the slot is free for a successor.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX cfg_models_tier_active_uniq
  ON cfg_models (model_type, tier)
  WHERE active = true AND tier IS NOT NULL;
