-- ============================================================================
-- Migration: TTS Voice Adjectives
-- Version: 023
-- Date: 2026-01-08
--
-- Purpose:
-- 1. Add adjective property to OpenAI TTS voices for UI display
-- 2. Remove shimmer voice (redundant with alloy)
-- 3. Add English adjective translations
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Update OpenAI TTS model with voice adjectives and remove shimmer
-- -----------------------------------------------------------------------------

UPDATE cfg_model_configs
SET
  capabilities = '{
    "voices": [
      {"id": "alloy", "name": "Alloy", "gender": "neutral", "adjective": "kräftig", "adjectiveEn": "powerful"},
      {"id": "echo", "name": "Echo", "gender": "male", "adjective": "anmutig", "adjectiveEn": "graceful"},
      {"id": "fable", "name": "Fable", "gender": "neutral", "adjective": "klar", "adjectiveEn": "clear"},
      {"id": "onyx", "name": "Onyx", "gender": "male", "adjective": "kräftig", "adjectiveEn": "powerful"},
      {"id": "nova", "name": "Nova", "gender": "female", "adjective": "warm", "adjectiveEn": "warm"}
    ],
    "languages": ["en", "de", "fr", "es", "it", "pt", "pl", "ja", "ko", "zh"],
    "formats": ["mp3", "wav", "opus", "aac", "flac"],
    "maxCharacters": 4096,
    "defaultVoice": "nova",
    "edenaiProvider": "openai",
    "pricing": {
      "perCharacter": 0.000015
    }
  }'::jsonb,
  updated_at = NOW()
WHERE model_name = 'edenai/openai-tts';

-- -----------------------------------------------------------------------------
-- Verification
-- -----------------------------------------------------------------------------

-- SELECT
--   model_name,
--   capabilities->'voices' as voices,
--   capabilities->'defaultVoice' as default_voice
-- FROM cfg_model_configs
-- WHERE model_name = 'edenai/openai-tts';
