-- ============================================================================
-- Migration: Add Gemini TTS Models (4 Genre-Styled Variants)
-- Version: 20260217140000
-- Date: 2026-02-17
--
-- Purpose:
-- 1. Extend provider CHECK constraint to include 'gemini'
-- 2. Add 4 Gemini TTS Flash models with genre-specific style prompts:
--    - gemini/tts-flash-kinderbuch (Children's book)
--    - gemini/tts-flash-youngadult (Young Adult)
--    - gemini/tts-flash-fairytale (Fairy Tale)
--    - gemini/tts-flash-romance (Romance)
--
-- Architecture:
-- - Each model is a pre-configured style variant of gemini-2.5-flash-preview-tts
-- - Styles are stored as `geminiStylePrompt` in capabilities JSONB
-- - Voice IDs are compound: gemini-{lang}-{voicetag}-{style}
-- - TTSWrapper extracts the real API voice name from the compound ID
-- - Gemini voices are multilingual (auto-detect), DE+EN curated selections
--
-- Auth: Vertex AI Service Account (GOOGLE_APPLICATION_CREDENTIALS)
-- Pricing: Token-based ($0.50/1M input + $10/1M audio output tokens)
--   ~32 audio tokens/sec, ~15 chars/sec speech → ~$0.000017/char real
--   Conservative estimate with buffer: $0.00002/char
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Extend provider CHECK constraint to include 'gemini'
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_models
DROP CONSTRAINT IF EXISTS cfg_models_provider_check;

ALTER TABLE cfg_models
ADD CONSTRAINT cfg_models_provider_check
CHECK (provider IN (
  'anthropic', 'google', 'openai', 'ollama', 'requesty',
  'azure', 'bedrock', 'vertex',
  'elevenlabs', 'playht', 'stability', 'midjourney', 'replicate',
  'edenai', 'fish-audio', 'inworld', 'gemini'
));

-- -----------------------------------------------------------------------------
-- STEP 2: Gemini TTS Flash - Kinderbuch (Children's Book)
-- Voices: Achernar, Aoede, Leda, Sadaltager, Sulafat
-- Warm, playful narration with gentle enthusiasm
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
  'gemini/tts-flash-kinderbuch',
  'gemini-tts-flash',
  'gemini',
  'tts',
  'Gemini Flash TTS - Children''s Book style. Warm, playful narration with gentle enthusiasm. Multilingual (auto-detect). Vertex AI auth.',
  9,   -- High quality (expressive style)
  8,   -- Fast
  6,   -- Mid-range cost
  true,
  '{
    "voices": [
      {"id": "gemini-de-achernar-kinderbuch", "name": "Achernar", "gender": "female", "language": "de-DE", "adjective": "sanft", "adjectiveEn": "soft"},
      {"id": "gemini-de-aoede-kinderbuch", "name": "Aoede", "gender": "female", "language": "de-DE", "adjective": "melodisch", "adjectiveEn": "melodic"},
      {"id": "gemini-de-leda-kinderbuch", "name": "Leda", "gender": "female", "language": "de-DE", "adjective": "jugendlich", "adjectiveEn": "youthful"},
      {"id": "gemini-de-sadaltager-kinderbuch", "name": "Sadaltager", "gender": "male", "language": "de-DE", "adjective": "wissend", "adjectiveEn": "knowledgeable"},
      {"id": "gemini-de-sulafat-kinderbuch", "name": "Sulafat", "gender": "female", "language": "de-DE", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "gemini-en-achernar-kinderbuch", "name": "Achernar", "gender": "female", "language": "en-US", "adjective": "soft", "adjectiveEn": "soft"},
      {"id": "gemini-en-aoede-kinderbuch", "name": "Aoede", "gender": "female", "language": "en-US", "adjective": "melodic", "adjectiveEn": "melodic"},
      {"id": "gemini-en-leda-kinderbuch", "name": "Leda", "gender": "female", "language": "en-US", "adjective": "youthful", "adjectiveEn": "youthful"},
      {"id": "gemini-en-sadaltager-kinderbuch", "name": "Sadaltager", "gender": "male", "language": "en-US", "adjective": "knowledgeable", "adjectiveEn": "knowledgeable"},
      {"id": "gemini-en-sulafat-kinderbuch", "name": "Sulafat", "gender": "female", "language": "en-US", "adjective": "warm", "adjectiveEn": "warm"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "gemini-de-aoede-kinderbuch",
    "pricing": {
      "perCharacter": 0.00002
    },
    "geminiModel": "gemini-2.5-flash-preview-tts",
    "geminiStylePrompt": "Read this like a warm, playful children''s book narrator with gentle enthusiasm:"
  }'::jsonb,
  '{
    "badges": ["creative", "allround"],
    "displayName": "Gemini Kinderbuch",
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
-- STEP 3: Gemini TTS Flash - Young Adult
-- Voices: Aoede, Leda, Zephyr
-- Emotionally engaging with tension and vulnerability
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
  'gemini/tts-flash-youngadult',
  'gemini-tts-flash',
  'gemini',
  'tts',
  'Gemini Flash TTS - Young Adult fiction style. Emotionally engaging with tension and vulnerability. Multilingual (auto-detect). Vertex AI auth.',
  9,
  8,
  6,
  true,
  '{
    "voices": [
      {"id": "gemini-de-aoede-youngadult", "name": "Aoede", "gender": "female", "language": "de-DE", "adjective": "melodisch", "adjectiveEn": "melodic"},
      {"id": "gemini-de-leda-youngadult", "name": "Leda", "gender": "female", "language": "de-DE", "adjective": "jugendlich", "adjectiveEn": "youthful"},
      {"id": "gemini-de-zephyr-youngadult", "name": "Zephyr", "gender": "female", "language": "de-DE", "adjective": "hell", "adjectiveEn": "bright"},
      {"id": "gemini-en-aoede-youngadult", "name": "Aoede", "gender": "female", "language": "en-US", "adjective": "melodic", "adjectiveEn": "melodic"},
      {"id": "gemini-en-leda-youngadult", "name": "Leda", "gender": "female", "language": "en-US", "adjective": "youthful", "adjectiveEn": "youthful"},
      {"id": "gemini-en-zephyr-youngadult", "name": "Zephyr", "gender": "female", "language": "en-US", "adjective": "bright", "adjectiveEn": "bright"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "gemini-de-leda-youngadult",
    "pricing": {
      "perCharacter": 0.00002
    },
    "geminiModel": "gemini-2.5-flash-preview-tts",
    "geminiStylePrompt": "Read this in an emotionally engaging young adult fiction style, with tension and vulnerability:"
  }'::jsonb,
  '{
    "badges": ["creative", "allround"],
    "displayName": "Gemini Young Adult",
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
-- STEP 4: Gemini TTS Flash - Fairy Tale
-- Voices: Aoede, Kore, Leda
-- Classic fairy tale narration with wonder and magic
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
  'gemini/tts-flash-fairytale',
  'gemini-tts-flash',
  'gemini',
  'tts',
  'Gemini Flash TTS - Fairy Tale style. Classic narrator with wonder and a touch of magic. Multilingual (auto-detect). Vertex AI auth.',
  9,
  8,
  6,
  true,
  '{
    "voices": [
      {"id": "gemini-de-aoede-fairytale", "name": "Aoede", "gender": "female", "language": "de-DE", "adjective": "melodisch", "adjectiveEn": "melodic"},
      {"id": "gemini-de-kore-fairytale", "name": "Kore", "gender": "female", "language": "de-DE", "adjective": "bestimmt", "adjectiveEn": "firm"},
      {"id": "gemini-de-leda-fairytale", "name": "Leda", "gender": "female", "language": "de-DE", "adjective": "jugendlich", "adjectiveEn": "youthful"},
      {"id": "gemini-en-aoede-fairytale", "name": "Aoede", "gender": "female", "language": "en-US", "adjective": "melodic", "adjectiveEn": "melodic"},
      {"id": "gemini-en-kore-fairytale", "name": "Kore", "gender": "female", "language": "en-US", "adjective": "firm", "adjectiveEn": "firm"},
      {"id": "gemini-en-leda-fairytale", "name": "Leda", "gender": "female", "language": "en-US", "adjective": "youthful", "adjectiveEn": "youthful"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "gemini-de-aoede-fairytale",
    "pricing": {
      "perCharacter": 0.00002
    },
    "geminiModel": "gemini-2.5-flash-preview-tts",
    "geminiStylePrompt": "Read this like a classic fairy tale narrator, with wonder and a touch of magic in your voice:"
  }'::jsonb,
  '{
    "badges": ["creative", "allround"],
    "displayName": "Gemini Fairy Tale",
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
-- STEP 5: Gemini TTS Flash - Romance
-- Voices: Leda
-- Soft, intimate narration with warmth and longing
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
  'gemini/tts-flash-romance',
  'gemini-tts-flash',
  'gemini',
  'tts',
  'Gemini Flash TTS - Romance style. Soft, intimate narration with warmth and longing. Multilingual (auto-detect). Vertex AI auth.',
  9,
  8,
  6,
  true,
  '{
    "voices": [
      {"id": "gemini-de-leda-romance", "name": "Leda", "gender": "female", "language": "de-DE", "adjective": "jugendlich", "adjectiveEn": "youthful"},
      {"id": "gemini-en-leda-romance", "name": "Leda", "gender": "female", "language": "en-US", "adjective": "youthful", "adjectiveEn": "youthful"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "gemini-de-leda-romance",
    "pricing": {
      "perCharacter": 0.00002
    },
    "geminiModel": "gemini-2.5-flash-preview-tts",
    "geminiStylePrompt": "Read this in a soft, intimate romance novel style with warmth and longing:"
  }'::jsonb,
  '{
    "badges": ["creative", "allround"],
    "displayName": "Gemini Romance",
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
