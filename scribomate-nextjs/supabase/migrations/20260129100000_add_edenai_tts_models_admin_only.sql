-- ============================================================================
-- Migration: Add EdenAI TTS Models (Admin-Only)
-- Version: 20260129100000
-- Date: 2026-01-29
--
-- Purpose:
-- 1. Add edenai/openai-tts model (OpenAI voices via EdenAI aggregator)
-- 2. Add edenai/elevenlabs-tts model (ElevenLabs voices via EdenAI aggregator)
-- Both models are admin-only (required_role = 'admin') for evaluation purposes.
-- No DPA required since only admin users access these providers.
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Insert EdenAI OpenAI TTS Model (Admin-Only)
-- -----------------------------------------------------------------------------
-- OpenAI TTS voices are multilingual (DE+EN) with natural intonation.
-- Voice IDs follow EdenAI convention: language code passed as voice.id,
-- specific voice selected via providerOptions.settings.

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
  required_role,
  capabilities,
  properties
) VALUES (
  'edenai/openai-tts',
  'openai-tts',
  'edenai',
  'tts',
  'OpenAI TTS via EdenAI - High quality multilingual voices (Admin Only)',
  9,  -- High quality
  8,  -- Fast
  6,  -- Mid-range cost (~$15/1M chars)
  true,
  'admin',
  '{
    "voices": [
      {"id": "en_alloy", "name": "Alloy", "gender": "neutral", "language": "en", "adjective": "versatile", "adjectiveEn": "versatile"},
      {"id": "en_echo", "name": "Echo", "gender": "male", "language": "en", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "en_fable", "name": "Fable", "gender": "neutral", "language": "en", "adjective": "erzählerisch", "adjectiveEn": "narrative"},
      {"id": "en_onyx", "name": "Onyx", "gender": "male", "language": "en", "adjective": "tief", "adjectiveEn": "deep"},
      {"id": "en_nova", "name": "Nova", "gender": "female", "language": "en", "adjective": "lebhaft", "adjectiveEn": "lively"},
      {"id": "en_shimmer", "name": "Shimmer", "gender": "female", "language": "en", "adjective": "sanft", "adjectiveEn": "gentle"},
      {"id": "de_alloy", "name": "Alloy (DE)", "gender": "neutral", "language": "de", "adjective": "vielseitig", "adjectiveEn": "versatile"},
      {"id": "de_echo", "name": "Echo (DE)", "gender": "male", "language": "de", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "de_fable", "name": "Fable (DE)", "gender": "neutral", "language": "de", "adjective": "erzählerisch", "adjectiveEn": "narrative"},
      {"id": "de_onyx", "name": "Onyx (DE)", "gender": "male", "language": "de", "adjective": "tief", "adjectiveEn": "deep"},
      {"id": "de_nova", "name": "Nova (DE)", "gender": "female", "language": "de", "adjective": "lebhaft", "adjectiveEn": "lively"},
      {"id": "de_shimmer", "name": "Shimmer (DE)", "gender": "female", "language": "de", "adjective": "sanft", "adjectiveEn": "gentle"}
    ],
    "languages": ["en", "de", "fr", "es", "it", "pt", "pl", "ja", "ko", "zh"],
    "formats": ["mp3", "wav", "opus", "aac", "flac"],
    "maxCharacters": 4096,
    "defaultVoice": "de_nova",
    "edenaiProvider": "openai",
    "pricing": {
      "perCharacter": 0.000015
    }
  }'::jsonb,
  '{
    "badges": ["admin", "premium", "natural"],
    "displayName": "OpenAI TTS (EdenAI)",
    "tier": "premium"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  active = EXCLUDED.active,
  required_role = EXCLUDED.required_role,
  description = EXCLUDED.description,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 2: Insert EdenAI ElevenLabs TTS Model (Admin-Only)
-- -----------------------------------------------------------------------------
-- ElevenLabs voices are high-quality, expressive, and support German.
-- Uses multilingual_v2 model via EdenAI for best quality.
-- Voice IDs are ElevenLabs voice names (resolved by EdenAI).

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
  required_role,
  capabilities,
  properties
) VALUES (
  'edenai/elevenlabs-tts',
  'elevenlabs-tts',
  'edenai',
  'tts',
  'ElevenLabs TTS via EdenAI - Premium expressive voices (Admin Only)',
  10, -- Highest quality
  7,  -- Good speed
  7,  -- Moderate cost via EdenAI (~$0.03/1K chars = $30/1M chars)
  true,
  'admin',
  '{
    "voices": [
      {"id": "en_Aria", "name": "Aria", "gender": "female", "language": "en", "adjective": "informativ", "adjectiveEn": "informative"},
      {"id": "en_Roger", "name": "Roger", "gender": "male", "language": "en", "adjective": "selbstsicher", "adjectiveEn": "confident"},
      {"id": "en_Sarah", "name": "Sarah", "gender": "female", "language": "en", "adjective": "professionell", "adjectiveEn": "professional"},
      {"id": "en_Laura", "name": "Laura", "gender": "female", "language": "en", "adjective": "frech", "adjectiveEn": "sassy"},
      {"id": "en_Charlie", "name": "Charlie", "gender": "male", "language": "en", "adjective": "lebhaft", "adjectiveEn": "lively"},
      {"id": "en_George", "name": "George", "gender": "male", "language": "en", "adjective": "erzählerisch", "adjectiveEn": "narrative"},
      {"id": "de_Aria", "name": "Aria (DE)", "gender": "female", "language": "de", "adjective": "informativ", "adjectiveEn": "informative"},
      {"id": "de_Roger", "name": "Roger (DE)", "gender": "male", "language": "de", "adjective": "selbstsicher", "adjectiveEn": "confident"},
      {"id": "de_Sarah", "name": "Sarah (DE)", "gender": "female", "language": "de", "adjective": "professionell", "adjectiveEn": "professional"},
      {"id": "de_Laura", "name": "Laura (DE)", "gender": "female", "language": "de", "adjective": "frech", "adjectiveEn": "sassy"},
      {"id": "de_Charlie", "name": "Charlie (DE)", "gender": "male", "language": "de", "adjective": "lebhaft", "adjectiveEn": "lively"},
      {"id": "de_George", "name": "George (DE)", "gender": "male", "language": "de", "adjective": "erzählerisch", "adjectiveEn": "narrative"}
    ],
    "languages": ["en", "de", "fr", "es", "it", "pt", "pl", "ja", "ko", "zh", "ar", "hi", "nl", "sv", "no", "da", "fi"],
    "formats": ["mp3", "wav", "ogg"],
    "maxCharacters": 5000,
    "defaultVoice": "de_Aria",
    "edenaiProvider": "elevenlabs",
    "edenaiVoiceIdFromVoice": true,
    "pricing": {
      "perCharacter": 0.00003
    }
  }'::jsonb,
  '{
    "badges": ["admin", "premium", "expressive"],
    "displayName": "ElevenLabs TTS (EdenAI)",
    "tier": "premium"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  active = EXCLUDED.active,
  required_role = EXCLUDED.required_role,
  description = EXCLUDED.description,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- Verification
-- -----------------------------------------------------------------------------

-- SELECT model_name, provider, model_type, required_role, active,
--        capabilities->'defaultVoice' as default_voice,
--        capabilities->'edenaiProvider' as edenai_provider
-- FROM cfg_models WHERE model_type = 'tts' AND provider = 'edenai';
