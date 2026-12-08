-- ============================================================================
-- Migration: Add Fish Audio TTS Model (Admin-Only)
-- Version: 20260129110000
-- Date: 2026-01-29
--
-- Purpose:
-- 1. Extend provider CHECK constraint to include 'fish-audio'
-- 2. Add fish-audio/s1 model (Fish Audio S1 voices, direct provider)
-- Admin-only (required_role = 'admin') for evaluation purposes.
-- No DPA required since only admin users access this provider.
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Extend provider CHECK constraint to include 'fish-audio'
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_models
DROP CONSTRAINT IF EXISTS cfg_models_provider_check;

ALTER TABLE cfg_models
ADD CONSTRAINT cfg_models_provider_check
CHECK (provider IN (
  'anthropic', 'google', 'openai', 'ollama', 'requesty',
  'azure', 'bedrock', 'vertex',
  'elevenlabs', 'playht', 'stability', 'midjourney', 'replicate',
  'edenai', 'fish-audio'
));

-- -----------------------------------------------------------------------------
-- STEP 2: Insert Fish Audio S1 TTS Model (Admin-Only)
-- -----------------------------------------------------------------------------
-- Fish Audio S1 is a 4B parameter model with:
-- - Automatic language detection (13 languages)
-- - 64+ emotional expressions via text markers
-- - Direct provider (not via EdenAI aggregator)
-- - Voices use referenceId (UUID) for selection
-- - Pricing: ~$15/1M UTF-8 bytes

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
  'fish-audio/s1',
  'fish-audio-s1',
  'fish-audio',
  'tts',
  'Fish Audio S1 - Expressive TTS with emotion markers, 4B params (Admin Only)',
  9,  -- High quality (S1 flagship model)
  7,  -- Good speed
  6,  -- Mid-range cost (~$15/1M UTF-8 bytes)
  true,
  'admin',
  '{
    "voices": [
      {"id": "90042f762dbf49baa2e7776d011eee6b", "name": "Vorlesen", "gender": "male", "language": "de", "adjective": "erzählerisch", "adjectiveEn": "narrative"},
      {"id": "40f470ff12064bf1897215b41819147c", "name": "Stoisch", "gender": "male", "language": "de", "adjective": "ruhig", "adjectiveEn": "calm"},
      {"id": "e891954162584409bce5cf43aebd1726", "name": "Bao", "gender": "female", "language": "de", "adjective": "nachrichtlich", "adjectiveEn": "news-like"},
      {"id": "88b18e0d81474a0ca08e2ea6f9df5ff4", "name": "Christa", "gender": "female", "language": "de", "adjective": "natürlich", "adjectiveEn": "natural"},
      {"id": "76fe193e97674d1ebd33541f23ab1622", "name": "Sachlich", "gender": "female", "language": "de", "adjective": "geschäftlich", "adjectiveEn": "professional"},
      {"id": "933563129e564b19a115bedd57b7406a", "name": "Sarah", "gender": "female", "language": "en", "adjective": "engagiert", "adjectiveEn": "engaged"},
      {"id": "b347db033a6549378b48d00acb0d06cd", "name": "Selene", "gender": "female", "language": "en", "adjective": "meditativ", "adjectiveEn": "meditative"},
      {"id": "d67524ad1936410896ad120583cb1117", "name": "Andrew", "gender": "male", "language": "en", "adjective": "tief", "adjectiveEn": "deep"},
      {"id": "55f0cafef00f4e16808bcd75c4b41a6f", "name": "Henry", "gender": "male", "language": "en", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "bf322df2096a46f18c579d0baa36f41d", "name": "Adrian", "gender": "male", "language": "en", "adjective": "klar", "adjectiveEn": "clear"},
      {"id": "536d3a5e000945adb7038665781a4aca", "name": "Ethan", "gender": "male", "language": "en", "adjective": "lebendig", "adjectiveEn": "lively"}
    ],
    "languages": ["en", "de", "fr", "es", "ja", "zh", "ko", "ar", "ru", "nl", "it", "pl", "pt"],
    "formats": ["mp3", "wav", "opus", "pcm"],
    "maxCharacters": 10000,
    "defaultVoice": "90042f762dbf49baa2e7776d011eee6b",
    "fishAudioModel": "s1",
    "emotionSupport": true,
    "pricing": {
      "perCharacter": 0.000015
    }
  }'::jsonb,
  '{
    "badges": ["admin", "premium", "expressive"],
    "displayName": "Fish Audio S1",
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
--        jsonb_array_length(capabilities->'voices') as voice_count
-- FROM cfg_models WHERE model_type = 'tts' AND provider = 'fish-audio';
