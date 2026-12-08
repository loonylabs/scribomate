-- ============================================================================
-- Migration: Add EdenAI TTS Models
-- Version: 013
-- Date: 2026-01-05
--
-- Purpose:
-- 1. Add 'edenai' to provider constraint
-- 2. Insert 3 TTS model configs: OpenAI, Google, Deepgram via EdenAI
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Update provider constraint to include edenai
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_model_configs
DROP CONSTRAINT IF EXISTS cfg_model_configs_provider_check;

ALTER TABLE cfg_model_configs
ADD CONSTRAINT cfg_model_configs_provider_check
CHECK (provider IN (
  'anthropic', 'google', 'openai', 'ollama', 'requesty',
  'azure', 'bedrock', 'vertex',
  'elevenlabs', 'playht', 'stability', 'midjourney', 'replicate',
  'edenai'  -- NEW: EdenAI aggregator for TTS
));

-- -----------------------------------------------------------------------------
-- STEP 2: Insert EdenAI OpenAI TTS Model
-- -----------------------------------------------------------------------------

INSERT INTO cfg_model_configs (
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
  'edenai/openai-tts',
  'openai-tts',
  'edenai',
  'tts',
  'OpenAI TTS via EdenAI - High quality voices with natural intonation',
  9,  -- High quality
  8,  -- Fast
  6,  -- Mid-range cost
  true,
  '{
    "voices": [
      {"id": "alloy", "name": "Alloy", "gender": "neutral", "language": "en"},
      {"id": "echo", "name": "Echo", "gender": "male", "language": "en"},
      {"id": "fable", "name": "Fable", "gender": "neutral", "language": "en"},
      {"id": "onyx", "name": "Onyx", "gender": "male", "language": "en"},
      {"id": "nova", "name": "Nova", "gender": "female", "language": "en"},
      {"id": "shimmer", "name": "Shimmer", "gender": "female", "language": "en"}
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
  '{
    "badges": ["premium", "natural"],
    "displayName": "OpenAI TTS"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 3: Insert EdenAI Google TTS Model
-- -----------------------------------------------------------------------------

INSERT INTO cfg_model_configs (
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
  'edenai/google-tts',
  'google-tts',
  'edenai',
  'tts',
  'Google Cloud TTS via EdenAI - WaveNet and Neural2 voices',
  8,  -- Good quality
  9,  -- Very fast
  8,  -- Budget-friendly
  true,
  '{
    "voices": [
      {"id": "en-US-Neural2-A", "name": "Neural2 A", "gender": "male", "language": "en-US"},
      {"id": "en-US-Neural2-C", "name": "Neural2 C", "gender": "female", "language": "en-US"},
      {"id": "en-US-Neural2-D", "name": "Neural2 D", "gender": "male", "language": "en-US"},
      {"id": "en-US-Neural2-F", "name": "Neural2 F", "gender": "female", "language": "en-US"},
      {"id": "de-DE-Neural2-A", "name": "German Neural2 A", "gender": "female", "language": "de-DE"},
      {"id": "de-DE-Neural2-B", "name": "German Neural2 B", "gender": "male", "language": "de-DE"}
    ],
    "languages": ["en-US", "en-GB", "de-DE", "fr-FR", "es-ES", "it-IT", "pt-BR", "ja-JP", "ko-KR", "zh-CN"],
    "formats": ["mp3", "wav", "ogg"],
    "maxCharacters": 5000,
    "defaultVoice": "en-US-Neural2-C",
    "edenaiProvider": "google",
    "pricing": {
      "perCharacter": 0.000004
    }
  }'::jsonb,
  '{
    "badges": ["budget", "fast"],
    "displayName": "Google TTS"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 4: Insert EdenAI Deepgram TTS Model
-- -----------------------------------------------------------------------------

INSERT INTO cfg_model_configs (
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
  'edenai/deepgram-tts',
  'deepgram-tts',
  'edenai',
  'tts',
  'Deepgram Aura TTS via EdenAI - Fast, natural-sounding speech synthesis',
  8,  -- Good quality
  10, -- Extremely fast (real-time streaming)
  7,  -- Moderate cost
  true,
  '{
    "voices": [
      {"id": "aura-asteria-en", "name": "Asteria", "gender": "female", "language": "en"},
      {"id": "aura-luna-en", "name": "Luna", "gender": "female", "language": "en"},
      {"id": "aura-stella-en", "name": "Stella", "gender": "female", "language": "en"},
      {"id": "aura-athena-en", "name": "Athena", "gender": "female", "language": "en"},
      {"id": "aura-hera-en", "name": "Hera", "gender": "female", "language": "en"},
      {"id": "aura-orion-en", "name": "Orion", "gender": "male", "language": "en"},
      {"id": "aura-arcas-en", "name": "Arcas", "gender": "male", "language": "en"},
      {"id": "aura-perseus-en", "name": "Perseus", "gender": "male", "language": "en"},
      {"id": "aura-angus-en", "name": "Angus", "gender": "male", "language": "en"},
      {"id": "aura-orpheus-en", "name": "Orpheus", "gender": "male", "language": "en"},
      {"id": "aura-helios-en", "name": "Helios", "gender": "male", "language": "en"},
      {"id": "aura-zeus-en", "name": "Zeus", "gender": "male", "language": "en"}
    ],
    "languages": ["en"],
    "formats": ["mp3", "wav", "flac", "aac", "opus"],
    "maxCharacters": 2000,
    "defaultVoice": "aura-asteria-en",
    "edenaiProvider": "deepgram",
    "pricing": {
      "perCharacter": 0.000015
    }
  }'::jsonb,
  '{
    "badges": ["fast", "streaming"],
    "displayName": "Deepgram TTS"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- STEP 5: Create index for TTS models
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_cfg_model_configs_tts_active
ON cfg_model_configs(model_type, active)
WHERE model_type = 'tts' AND active = true;

-- -----------------------------------------------------------------------------
-- Verification
-- -----------------------------------------------------------------------------

-- SELECT model_name, provider, model_type, capabilities->'defaultVoice', active
-- FROM cfg_model_configs WHERE model_type = 'tts';
