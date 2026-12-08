-- ============================================================================
-- Migration: Multi-Voice V2 Foundation
-- Version: 20260417030000
-- Date: 2026-04-17
--
-- Purpose:
-- 1. Add voice_config JSONB columns to cnt_books, cnt_series, cnt_worlds,
--    cnt_entities for the new voice cascade (Series → World → Entity →
--    Book.adhocSpeakers → Narrator fallback).
-- 2. Clean-cut reset of cnt_book_sections.voice_assignments (no production
--    data exists — feature was pre-launch).
-- 3. Register new TTS model `gemini-3.1-flash-tts-preview` for dialog
--    synthesis via tts-middleware 0.12.0 `synthesizeDialog()`.
--
-- Related:
-- - MULTI_VOICE_V2.md (internal wiki, not published)
-- - docs/stories/mv01_foundation-schema-cascade.md
--
-- Pricing reference:
-- Gemini 3.1 Flash TTS: $1.00/M input tokens + $20/M audio output tokens.
-- Conservative per-character estimate: $0.00002 (same as existing Gemini TTS
-- models). Middleware returns billing.characters aggregated per call.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- STEP 1: Add voice_config JSONB columns
-- ----------------------------------------------------------------------------

ALTER TABLE cnt_books    ADD COLUMN IF NOT EXISTS voice_config JSONB;
ALTER TABLE cnt_series   ADD COLUMN IF NOT EXISTS voice_config JSONB;
ALTER TABLE cnt_worlds   ADD COLUMN IF NOT EXISTS voice_config JSONB;
ALTER TABLE cnt_entities ADD COLUMN IF NOT EXISTS voice_config JSONB;

COMMENT ON COLUMN cnt_books.voice_config    IS 'Multi-Voice V2: narrator config + adhoc speakers registry (whiteboard stories)';
COMMENT ON COLUMN cnt_series.voice_config   IS 'Multi-Voice V2: series-level narrator and character voice defaults';
COMMENT ON COLUMN cnt_worlds.voice_config   IS 'Multi-Voice V2: world-level narrator and character voice defaults';
COMMENT ON COLUMN cnt_entities.voice_config IS 'Multi-Voice V2: entity-specific voice assignment + optional stylePresetDefault';

-- ----------------------------------------------------------------------------
-- STEP 2: Clean-cut reset of old voice_assignments
-- Old shape (V1 with startOffset/endOffset segments + audioTimeline) is not
-- forward-compatible with the V2 turn-based shape. No production data exists
-- (feature was pre-launch, test-environment only).
-- ----------------------------------------------------------------------------

UPDATE cnt_book_sections SET voice_assignments = NULL WHERE voice_assignments IS NOT NULL;

COMMENT ON COLUMN cnt_book_sections.voice_assignments IS 'Multi-Voice V2 (turn + segment based). See MULTI_VOICE_V2.md (internal wiki, not published) § 3.4';

-- ----------------------------------------------------------------------------
-- STEP 3: Register Gemini 3.1 Flash TTS Preview model
-- Single-entry model (not a genre variant like the older Gemini TTS entries).
-- Voices are provider-level (12 voices, all multilingual).
-- ----------------------------------------------------------------------------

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
  'gemini-3.1-flash-tts-preview',
  'gemini-3.1-flash-tts',
  'gemini',
  'tts',
  'Gemini 3.1 Flash TTS Preview — Multi-speaker dialog synthesis with inline audio tags ([sigh], [whispering], [laughing]). Single API call per section via tts-middleware 0.12.0 synthesizeDialog(). Vertex AI auth.',
  10,
  8,
  6,
  true,
  '{
    "voices": [
      {"id": "Kore",       "name": "Kore",       "gender": "female", "character": "Firm"},
      {"id": "Aoede",      "name": "Aoede",      "gender": "female", "character": "Breezy"},
      {"id": "Leda",       "name": "Leda",       "gender": "female", "character": "Youthful"},
      {"id": "Zephyr",     "name": "Zephyr",     "gender": "female", "character": "Bright"},
      {"id": "Achernar",   "name": "Achernar",   "gender": "female", "character": "Soft"},
      {"id": "Sulafat",    "name": "Sulafat",    "gender": "female", "character": "Warm"},
      {"id": "Charon",     "name": "Charon",     "gender": "male",   "character": "Informative"},
      {"id": "Puck",       "name": "Puck",       "gender": "male",   "character": "Upbeat"},
      {"id": "Orus",       "name": "Orus",       "gender": "male",   "character": "Firm"},
      {"id": "Fenrir",     "name": "Fenrir",     "gender": "male",   "character": "Excitable"},
      {"id": "Gacrux",     "name": "Gacrux",     "gender": "male",   "character": "Mature"},
      {"id": "Sadaltager", "name": "Sadaltager", "gender": "male",   "character": "Knowledgeable"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "Charon",
    "pricing": {
      "perCharacter": 0.00002
    },
    "geminiModel": "gemini-3.1-flash-tts-preview",
    "supportsDialog": true,
    "supportsMultiSpeaker": true,
    "supportsAudioTags": true,
    "maxSpeakersPerSegment": 2,
    "maxBytesPerSegment": 4000
  }'::jsonb,
  '{
    "badges": ["creative", "premium"],
    "displayName": "Gemini 3.1 Dialog TTS",
    "tier": "premium",
    "actionName": "dialog-tts-gemini-3.1"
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

COMMIT;
