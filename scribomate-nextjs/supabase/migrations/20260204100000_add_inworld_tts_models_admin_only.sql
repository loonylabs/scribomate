-- ============================================================================
-- Migration: Add Inworld TTS 1.5 Models (Admin-Only)
-- Version: 20260204100000
-- Date: 2026-02-04
--
-- Purpose:
-- 1. Extend provider CHECK constraint to include 'inworld'
-- 2. Add inworld/tts-1.5-max model (expressive, ~200ms latency, $10/1M chars)
-- 3. Add inworld/tts-1.5-mini model (ultra-low latency ~120ms, $5/1M chars)
-- Admin-only (required_role = 'admin') for evaluation purposes.
-- No DPA required since only admin users access this provider.
-- No EU data residency guarantees.
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Extend provider CHECK constraint to include 'inworld'
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_models
DROP CONSTRAINT IF EXISTS cfg_models_provider_check;

ALTER TABLE cfg_models
ADD CONSTRAINT cfg_models_provider_check
CHECK (provider IN (
  'anthropic', 'google', 'openai', 'ollama', 'requesty',
  'azure', 'bedrock', 'vertex',
  'elevenlabs', 'playht', 'stability', 'midjourney', 'replicate',
  'edenai', 'fish-audio', 'inworld'
));

-- -----------------------------------------------------------------------------
-- STEP 2: Insert Inworld TTS 1.5 Max Model (Admin-Only)
-- -----------------------------------------------------------------------------
-- Inworld TTS 1.5 Max features:
-- - Rich, expressive output with ~200ms P90 latency
-- - 15 languages: EN, ES, FR, KO, NL, ZH, DE, IT, JA, PL, PT, RU, HI, AR, HE
-- - 22 voices available
-- - Pricing: $10/1M characters
-- - Temperature control for expressiveness (0-2, default 1.1)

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
  'inworld/tts-1.5-max',
  'inworld-tts-1.5',
  'inworld',
  'tts',
  'Inworld TTS 1.5 Max - Expressive TTS with 22 voices, 15 languages (Admin Only)',
  9,  -- High quality (expressive model)
  7,  -- Good speed (~200ms latency)
  5,  -- Mid-range cost ($10/1M chars)
  true,
  'admin',
  '{
    "voices": [
      {"id": "Alex", "name": "Alex", "gender": "male", "language": "en", "adjective": "neutral", "adjectiveEn": "neutral"},
      {"id": "Ashley", "name": "Ashley", "gender": "female", "language": "en", "adjective": "freundlich", "adjectiveEn": "friendly"},
      {"id": "Craig", "name": "Craig", "gender": "male", "language": "en", "adjective": "professionell", "adjectiveEn": "professional"},
      {"id": "Deborah", "name": "Deborah", "gender": "female", "language": "en", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "Dennis", "name": "Dennis", "gender": "male", "language": "en", "adjective": "klar", "adjectiveEn": "clear"},
      {"id": "Dominus", "name": "Dominus", "gender": "male", "language": "en", "adjective": "autoritär", "adjectiveEn": "authoritative"},
      {"id": "Edward", "name": "Edward", "gender": "male", "language": "en", "adjective": "klassisch", "adjectiveEn": "classic"},
      {"id": "Elizabeth", "name": "Elizabeth", "gender": "female", "language": "en", "adjective": "elegant", "adjectiveEn": "elegant"},
      {"id": "Hades", "name": "Hades", "gender": "male", "language": "en", "adjective": "tief", "adjectiveEn": "deep"},
      {"id": "Heitor", "name": "Heitor", "gender": "male", "language": "pt", "adjective": "lebhaft", "adjectiveEn": "lively"},
      {"id": "Julia", "name": "Julia", "gender": "female", "language": "en", "adjective": "natürlich", "adjectiveEn": "natural"},
      {"id": "Maitê", "name": "Maitê", "gender": "female", "language": "pt", "adjective": "melodisch", "adjectiveEn": "melodic"},
      {"id": "Mark", "name": "Mark", "gender": "male", "language": "en", "adjective": "nachrichtlich", "adjectiveEn": "news-like"},
      {"id": "Olivia", "name": "Olivia", "gender": "female", "language": "en", "adjective": "sanft", "adjectiveEn": "gentle"},
      {"id": "Pixie", "name": "Pixie", "gender": "female", "language": "en", "adjective": "verspielt", "adjectiveEn": "playful"},
      {"id": "Priya", "name": "Priya", "gender": "female", "language": "hi", "adjective": "ausdrucksstark", "adjectiveEn": "expressive"},
      {"id": "Ronald", "name": "Ronald", "gender": "male", "language": "en", "adjective": "vertrauenswürdig", "adjectiveEn": "trustworthy"},
      {"id": "Sarah", "name": "Sarah", "gender": "female", "language": "en", "adjective": "engagiert", "adjectiveEn": "engaged"},
      {"id": "Shaun", "name": "Shaun", "gender": "male", "language": "en", "adjective": "lässig", "adjectiveEn": "casual"},
      {"id": "Theodore", "name": "Theodore", "gender": "male", "language": "en", "adjective": "erzählerisch", "adjectiveEn": "narrative"},
      {"id": "Timothy", "name": "Timothy", "gender": "male", "language": "en", "adjective": "freundlich", "adjectiveEn": "friendly"},
      {"id": "Wendy", "name": "Wendy", "gender": "female", "language": "en", "adjective": "hell", "adjectiveEn": "bright"}
    ],
    "languages": ["en", "es", "fr", "ko", "nl", "zh", "de", "it", "ja", "pl", "pt", "ru", "hi", "ar", "he"],
    "formats": ["mp3", "wav", "opus", "flac"],
    "maxCharacters": 2000,
    "defaultVoice": "Ashley",
    "inworldModelId": "inworld-tts-1.5-max",
    "temperatureDefault": 1.1,
    "temperatureRange": {"min": 0, "max": 2},
    "pricing": {
      "perCharacter": 0.00001
    }
  }'::jsonb,
  '{
    "badges": ["admin", "premium", "expressive"],
    "displayName": "Inworld TTS 1.5 Max",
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
-- STEP 3: Insert Inworld TTS 1.5 Mini Model (Admin-Only)
-- -----------------------------------------------------------------------------
-- Inworld TTS 1.5 Mini features:
-- - Ultra-low latency ~120ms P90 (optimized for real-time)
-- - Same 15 languages and 22 voices as Max
-- - Pricing: $5/1M characters (50% cheaper than Max)
-- - Slightly less expressive than Max, but faster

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
  'inworld/tts-1.5-mini',
  'inworld-tts-1.5',
  'inworld',
  'tts',
  'Inworld TTS 1.5 Mini - Ultra-low latency TTS (~120ms), 22 voices (Admin Only)',
  8,  -- Good quality (slightly less expressive than Max)
  9,  -- Excellent speed (~120ms latency)
  7,  -- Good value ($5/1M chars)
  true,
  'admin',
  '{
    "voices": [
      {"id": "Alex", "name": "Alex", "gender": "male", "language": "en", "adjective": "neutral", "adjectiveEn": "neutral"},
      {"id": "Ashley", "name": "Ashley", "gender": "female", "language": "en", "adjective": "freundlich", "adjectiveEn": "friendly"},
      {"id": "Craig", "name": "Craig", "gender": "male", "language": "en", "adjective": "professionell", "adjectiveEn": "professional"},
      {"id": "Deborah", "name": "Deborah", "gender": "female", "language": "en", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "Dennis", "name": "Dennis", "gender": "male", "language": "en", "adjective": "klar", "adjectiveEn": "clear"},
      {"id": "Dominus", "name": "Dominus", "gender": "male", "language": "en", "adjective": "autoritär", "adjectiveEn": "authoritative"},
      {"id": "Edward", "name": "Edward", "gender": "male", "language": "en", "adjective": "klassisch", "adjectiveEn": "classic"},
      {"id": "Elizabeth", "name": "Elizabeth", "gender": "female", "language": "en", "adjective": "elegant", "adjectiveEn": "elegant"},
      {"id": "Hades", "name": "Hades", "gender": "male", "language": "en", "adjective": "tief", "adjectiveEn": "deep"},
      {"id": "Heitor", "name": "Heitor", "gender": "male", "language": "pt", "adjective": "lebhaft", "adjectiveEn": "lively"},
      {"id": "Julia", "name": "Julia", "gender": "female", "language": "en", "adjective": "natürlich", "adjectiveEn": "natural"},
      {"id": "Maitê", "name": "Maitê", "gender": "female", "language": "pt", "adjective": "melodisch", "adjectiveEn": "melodic"},
      {"id": "Mark", "name": "Mark", "gender": "male", "language": "en", "adjective": "nachrichtlich", "adjectiveEn": "news-like"},
      {"id": "Olivia", "name": "Olivia", "gender": "female", "language": "en", "adjective": "sanft", "adjectiveEn": "gentle"},
      {"id": "Pixie", "name": "Pixie", "gender": "female", "language": "en", "adjective": "verspielt", "adjectiveEn": "playful"},
      {"id": "Priya", "name": "Priya", "gender": "female", "language": "hi", "adjective": "ausdrucksstark", "adjectiveEn": "expressive"},
      {"id": "Ronald", "name": "Ronald", "gender": "male", "language": "en", "adjective": "vertrauenswürdig", "adjectiveEn": "trustworthy"},
      {"id": "Sarah", "name": "Sarah", "gender": "female", "language": "en", "adjective": "engagiert", "adjectiveEn": "engaged"},
      {"id": "Shaun", "name": "Shaun", "gender": "male", "language": "en", "adjective": "lässig", "adjectiveEn": "casual"},
      {"id": "Theodore", "name": "Theodore", "gender": "male", "language": "en", "adjective": "erzählerisch", "adjectiveEn": "narrative"},
      {"id": "Timothy", "name": "Timothy", "gender": "male", "language": "en", "adjective": "freundlich", "adjectiveEn": "friendly"},
      {"id": "Wendy", "name": "Wendy", "gender": "female", "language": "en", "adjective": "hell", "adjectiveEn": "bright"}
    ],
    "languages": ["en", "es", "fr", "ko", "nl", "zh", "de", "it", "ja", "pl", "pt", "ru", "hi", "ar", "he"],
    "formats": ["mp3", "wav", "opus", "flac"],
    "maxCharacters": 2000,
    "defaultVoice": "Ashley",
    "inworldModelId": "inworld-tts-1.5-mini",
    "temperatureDefault": 1.1,
    "temperatureRange": {"min": 0, "max": 2},
    "pricing": {
      "perCharacter": 0.000005
    }
  }'::jsonb,
  '{
    "badges": ["admin", "fast"],
    "displayName": "Inworld TTS 1.5 Mini",
    "tier": "standard"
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
--        jsonb_array_length(capabilities->'voices') as voice_count,
--        capabilities->'pricing'->'perCharacter' as price_per_char
-- FROM cfg_models WHERE model_type = 'tts' AND provider = 'inworld';
