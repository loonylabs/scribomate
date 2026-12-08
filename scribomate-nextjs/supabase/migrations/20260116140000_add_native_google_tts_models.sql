-- ============================================================================
-- Migration: Add Native Google Cloud TTS Models & Deactivate EdenAI
-- Version: 20260116140000
-- Date: 2026-01-16
--
-- Purpose:
-- 1. Add native Google Cloud TTS models (Studio, Chirp3-HD, Neural2, Standard)
-- 2. Deactivate EdenAI TTS models (no DPA available)
--
-- Pricing (per million characters):
-- - Studio: $160 (premium, long-form content)
-- - Chirp3-HD: $16 (Gemini-based, newest generation)
-- - Neural2/WaveNet: $16 (DeepMind, business standard)
-- - Standard: $4 (parametric, budget)
--
-- Note: Google Cloud TTS uses EU multi-region endpoint for DSGVO (Chirp3-HD/Studio require 'eu')
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Add 'google' to provider constraint if not exists
-- (should already be there, but ensure it)
-- Note: Table was renamed from cfg_model_configs to cfg_models in migration 20260115083627
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_models
DROP CONSTRAINT IF EXISTS cfg_models_provider_check;

ALTER TABLE cfg_models
ADD CONSTRAINT cfg_models_provider_check
CHECK (provider IN (
  'anthropic', 'google', 'openai', 'ollama', 'requesty',
  'azure', 'bedrock', 'vertex',
  'elevenlabs', 'playht', 'stability', 'midjourney', 'replicate',
  'edenai'
));

-- -----------------------------------------------------------------------------
-- STEP 2: Insert Google TTS Studio Model (Premium - $160/Million)
-- Highest quality for audiobooks and long-form content
-- -----------------------------------------------------------------------------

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
  capabilities,
  properties
) VALUES (
  'google/tts-studio',
  'google-tts-studio',
  'google',
  'tts',
  'Google Cloud TTS Studio - Premium quality for audiobooks. Extremely natural with breathing and emphasis. EU endpoint (Frankfurt).',
  10,  -- Highest quality
  7,   -- Moderate speed
  2,   -- Premium pricing
  true,
  '{
    "voices": [
      {"id": "de-DE-Studio-C", "name": "Studio C", "gender": "female", "language": "de-DE", "adjective": "professionell", "adjectiveEn": "professional"},
      {"id": "de-DE-Studio-B", "name": "Studio B", "gender": "male", "language": "de-DE", "adjective": "tief", "adjectiveEn": "deep"},
      {"id": "en-US-Studio-O", "name": "Studio O", "gender": "female", "language": "en-US", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "en-US-Studio-Q", "name": "Studio Q", "gender": "male", "language": "en-US", "adjective": "klar", "adjectiveEn": "clear"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav", "ogg"],
    "maxCharacters": 5000,
    "defaultVoice": "de-DE-Studio-C",
    "region": "eu",
    "pricing": {
      "perCharacter": 0.00016
    }
  }'::jsonb,
  '{
    "badges": ["premium", "verbose"],
    "displayName": "Google Studio",
    "tier": "premium"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 3: Insert Google TTS Chirp3-HD Model (Gemini-based - $16/Million)
-- Newest generation with expressive, emotional voices
-- -----------------------------------------------------------------------------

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
  capabilities,
  properties
) VALUES (
  'google/tts-chirp3',
  'google-tts-chirp3',
  'google',
  'tts',
  'Google Cloud TTS Chirp3-HD - Newest Gemini-based voices. Expressive and emotional. EU endpoint (Frankfurt).',
  9,   -- Very high quality
  8,   -- Fast
  6,   -- Mid-range cost
  true,
  '{
    "voices": [
      {"id": "de-DE-Chirp3-HD-Aoede", "name": "Aoede", "gender": "female", "language": "de-DE", "adjective": "melodisch", "adjectiveEn": "melodic"},
      {"id": "de-DE-Chirp3-HD-Kore", "name": "Kore", "gender": "female", "language": "de-DE", "adjective": "sanft", "adjectiveEn": "gentle"},
      {"id": "de-DE-Chirp3-HD-Leda", "name": "Leda", "gender": "female", "language": "de-DE", "adjective": "elegant", "adjectiveEn": "elegant"},
      {"id": "de-DE-Chirp3-HD-Zephyr", "name": "Zephyr", "gender": "female", "language": "de-DE", "adjective": "luftig", "adjectiveEn": "airy"},
      {"id": "de-DE-Chirp3-HD-Fenrir", "name": "Fenrir", "gender": "male", "language": "de-DE", "adjective": "kraftvoll", "adjectiveEn": "powerful"},
      {"id": "de-DE-Chirp3-HD-Puck", "name": "Puck", "gender": "male", "language": "de-DE", "adjective": "lebhaft", "adjectiveEn": "lively"},
      {"id": "de-DE-Chirp3-HD-Orus", "name": "Orus", "gender": "male", "language": "de-DE", "adjective": "ruhig", "adjectiveEn": "calm"},
      {"id": "de-DE-Chirp3-HD-Charon", "name": "Charon", "gender": "male", "language": "de-DE", "adjective": "geheimnisvoll", "adjectiveEn": "mysterious"},
      {"id": "en-US-Chirp3-HD-Aoede", "name": "Aoede", "gender": "female", "language": "en-US", "adjective": "melodic", "adjectiveEn": "melodic"},
      {"id": "en-US-Chirp3-HD-Kore", "name": "Kore", "gender": "female", "language": "en-US", "adjective": "gentle", "adjectiveEn": "gentle"},
      {"id": "en-US-Chirp3-HD-Leda", "name": "Leda", "gender": "female", "language": "en-US", "adjective": "elegant", "adjectiveEn": "elegant"},
      {"id": "en-US-Chirp3-HD-Zephyr", "name": "Zephyr", "gender": "female", "language": "en-US", "adjective": "airy", "adjectiveEn": "airy"},
      {"id": "en-US-Chirp3-HD-Fenrir", "name": "Fenrir", "gender": "male", "language": "en-US", "adjective": "powerful", "adjectiveEn": "powerful"},
      {"id": "en-US-Chirp3-HD-Puck", "name": "Puck", "gender": "male", "language": "en-US", "adjective": "lively", "adjectiveEn": "lively"},
      {"id": "en-US-Chirp3-HD-Orus", "name": "Orus", "gender": "male", "language": "en-US", "adjective": "calm", "adjectiveEn": "calm"},
      {"id": "en-US-Chirp3-HD-Charon", "name": "Charon", "gender": "male", "language": "en-US", "adjective": "mysterious", "adjectiveEn": "mysterious"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav", "ogg"],
    "maxCharacters": 5000,
    "defaultVoice": "de-DE-Chirp3-HD-Aoede",
    "region": "eu",
    "pricing": {
      "perCharacter": 0.000016
    }
  }'::jsonb,
  '{
    "badges": ["allround", "creative"],
    "displayName": "Google Chirp3-HD",
    "tier": "high"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 4: Insert Google TTS Neural2 Model (Business Standard - $16/Million)
-- DeepMind WaveNet technology - proven quality
-- -----------------------------------------------------------------------------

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
  capabilities,
  properties
) VALUES (
  'google/tts-neural2',
  'google-tts-neural2',
  'google',
  'tts',
  'Google Cloud TTS Neural2 - DeepMind WaveNet technology. Business standard quality. EU endpoint (Frankfurt).',
  8,   -- High quality
  9,   -- Fast
  7,   -- Good value
  true,
  '{
    "voices": [
      {"id": "de-DE-Neural2-G", "name": "Eva", "gender": "female", "language": "de-DE", "adjective": "natürlich", "adjectiveEn": "natural"},
      {"id": "de-DE-Neural2-H", "name": "Max", "gender": "male", "language": "de-DE", "adjective": "klar", "adjectiveEn": "clear"},
      {"id": "en-US-Neural2-C", "name": "Emma", "gender": "female", "language": "en-US", "adjective": "freundlich", "adjectiveEn": "friendly"},
      {"id": "en-US-Neural2-D", "name": "James", "gender": "male", "language": "en-US", "adjective": "professionell", "adjectiveEn": "professional"},
      {"id": "en-US-Neural2-F", "name": "Sophie", "gender": "female", "language": "en-US", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "en-US-Neural2-A", "name": "Michael", "gender": "male", "language": "en-US", "adjective": "selbstsicher", "adjectiveEn": "confident"},
      {"id": "en-US-Neural2-I", "name": "Ryan", "gender": "male", "language": "en-US", "adjective": "energisch", "adjectiveEn": "energetic"},
      {"id": "en-US-Neural2-J", "name": "Daniel", "gender": "male", "language": "en-US", "adjective": "ruhig", "adjectiveEn": "calm"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav", "ogg"],
    "maxCharacters": 5000,
    "defaultVoice": "de-DE-Neural2-G",
    "region": "eu",
    "pricing": {
      "perCharacter": 0.000016
    }
  }'::jsonb,
  '{
    "badges": ["allround", "balanced"],
    "displayName": "Google Neural2",
    "tier": "standard"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 5: Insert Google TTS Standard Model (Budget - $4/Million)
-- Parametric synthesis - cost-effective for high volume
-- -----------------------------------------------------------------------------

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
  capabilities,
  properties
) VALUES (
  'google/tts-standard',
  'google-tts-standard',
  'google',
  'tts',
  'Google Cloud TTS Standard - Budget-friendly parametric synthesis. Fast and cost-effective. EU endpoint (Frankfurt).',
  5,   -- Basic quality
  10,  -- Very fast
  10,  -- Cheapest
  true,
  '{
    "voices": [
      {"id": "de-DE-Standard-G", "name": "Klara", "gender": "female", "language": "de-DE", "adjective": "klassisch", "adjectiveEn": "classic"},
      {"id": "de-DE-Standard-H", "name": "Felix", "gender": "male", "language": "de-DE", "adjective": "neutral", "adjectiveEn": "neutral"},
      {"id": "en-US-Standard-C", "name": "Clara", "gender": "female", "language": "en-US", "adjective": "klar", "adjectiveEn": "clear"},
      {"id": "en-US-Standard-D", "name": "David", "gender": "male", "language": "en-US", "adjective": "stabil", "adjectiveEn": "steady"},
      {"id": "en-US-Standard-E", "name": "Anna", "gender": "female", "language": "en-US", "adjective": "hell", "adjectiveEn": "bright"},
      {"id": "en-US-Standard-A", "name": "Thomas", "gender": "male", "language": "en-US", "adjective": "schlicht", "adjectiveEn": "basic"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav", "ogg"],
    "maxCharacters": 5000,
    "defaultVoice": "de-DE-Standard-G",
    "region": "eu",
    "pricing": {
      "perCharacter": 0.000004
    }
  }'::jsonb,
  '{
    "badges": ["budget", "fast"],
    "displayName": "Google Standard",
    "tier": "budget"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 6: Deactivate EdenAI TTS Models (No DPA)
-- -----------------------------------------------------------------------------

UPDATE cfg_models
SET
  active = false,
  description = description || ' [DEACTIVATED: No DPA available]',
  updated_at = NOW()
WHERE model_name IN (
  'edenai/openai-tts',
  'edenai/google-tts',
  'edenai/deepgram-tts'
)
AND active = true;

-- -----------------------------------------------------------------------------
-- Verification Query (uncomment to test)
-- -----------------------------------------------------------------------------

-- SELECT
--   model_name,
--   provider,
--   model_type,
--   quality_score,
--   cost_score,
--   capabilities->'defaultVoice' as default_voice,
--   capabilities->'pricing'->'perCharacter' as price_per_char,
--   active
-- FROM cfg_model_configs
-- WHERE model_type = 'tts'
-- ORDER BY active DESC, quality_score DESC;
