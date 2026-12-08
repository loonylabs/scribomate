-- ============================================================================
-- Migration: Update Chirp3-HD Badge to Premium & Ensure Studio is Disabled
-- Version: 20260116225009
-- Date: 2026-01-16
--
-- Purpose:
-- 1. Change Chirp3-HD badges from ["allround", "creative"] to ["premium", "creative"]
--    to better reflect its quality tier (newest, best quality voices)
-- 2. Ensure Google Studio model is deactivated (if it exists)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Update Chirp3-HD badges to include "premium"
-- -----------------------------------------------------------------------------

UPDATE cfg_models
SET
  properties = jsonb_set(
    properties,
    '{badges}',
    '["premium", "creative"]'::jsonb
  ),
  updated_at = NOW()
WHERE model_name = 'google/tts-chirp3';

-- -----------------------------------------------------------------------------
-- STEP 2: Ensure Google Studio is deactivated (idempotent)
-- This handles both cases: Studio exists and is active, or doesn't exist
-- -----------------------------------------------------------------------------

UPDATE cfg_models
SET
  active = false,
  updated_at = NOW()
WHERE model_name = 'google/tts-studio'
AND active = true;

-- -----------------------------------------------------------------------------
-- Verification (uncomment to test)
-- -----------------------------------------------------------------------------

-- SELECT model_name, active, properties->>'badges' as badges
-- FROM cfg_models
-- WHERE model_type = 'tts'
-- ORDER BY active DESC, quality_score DESC;
