-- ============================================================================
-- Migration: Multi-Voice V2 Model Visibility
-- Version: 20260417040000
-- Date: 2026-04-17
--
-- Purpose:
-- 1. Add the 4 missing Gemini voices (Achernar, Sulafat, Gacrux, Sadaltager)
--    to `google/tts-chirp3` in both DE and EN locales. Before this migration
--    Chirp3-HD only exposed 8 of the 12 voices in the model selector.
-- 2. Mark `gemini-3.1-flash-tts-preview` with `properties.dialogOnly: true`
--    so the single-voice TTS selector can filter it out (it's exclusively
--    used by the Multi-Voice V2 synthesizeDialog() path).
--
-- Related:
-- - MULTI_VOICE_V2.md (internal wiki, not published)
-- - Stories mv01-mv06
-- - Migration 20260417030000 (added gemini-3.1-flash-tts-preview entry)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- STEP 1: Extend google/tts-chirp3 voices (8 new entries)
-- ----------------------------------------------------------------------------

UPDATE cfg_models m
SET capabilities = jsonb_set(
  m.capabilities,
  '{voices}',
  (m.capabilities->'voices') || COALESCE((
    SELECT jsonb_agg(nv)
    FROM jsonb_array_elements('[
      {"id": "de-DE-Chirp3-HD-Achernar",   "name": "Achernar",   "gender": "female", "language": "de-DE", "adjective": "sanft",           "adjectiveEn": "soft"},
      {"id": "de-DE-Chirp3-HD-Sulafat",    "name": "Sulafat",    "gender": "female", "language": "de-DE", "adjective": "warm",            "adjectiveEn": "warm"},
      {"id": "de-DE-Chirp3-HD-Gacrux",     "name": "Gacrux",     "gender": "male",   "language": "de-DE", "adjective": "abgeklärt",       "adjectiveEn": "mature"},
      {"id": "de-DE-Chirp3-HD-Sadaltager", "name": "Sadaltager", "gender": "male",   "language": "de-DE", "adjective": "wissend",         "adjectiveEn": "knowledgeable"},
      {"id": "en-US-Chirp3-HD-Achernar",   "name": "Achernar",   "gender": "female", "language": "en-US", "adjective": "soft",            "adjectiveEn": "soft"},
      {"id": "en-US-Chirp3-HD-Sulafat",    "name": "Sulafat",    "gender": "female", "language": "en-US", "adjective": "warm",            "adjectiveEn": "warm"},
      {"id": "en-US-Chirp3-HD-Gacrux",     "name": "Gacrux",     "gender": "male",   "language": "en-US", "adjective": "mature",          "adjectiveEn": "mature"},
      {"id": "en-US-Chirp3-HD-Sadaltager", "name": "Sadaltager", "gender": "male",   "language": "en-US", "adjective": "knowledgeable",   "adjectiveEn": "knowledgeable"}
    ]'::jsonb) nv
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(m.capabilities->'voices') ev
      WHERE ev->>'id' = nv->>'id'
    )
  ), '[]'::jsonb)
),
updated_at = NOW()
WHERE m.model_name = 'google/tts-chirp3';

-- ----------------------------------------------------------------------------
-- STEP 2: Mark the Dialog-only TTS model so the single-voice selector filters it out
-- ----------------------------------------------------------------------------

UPDATE cfg_models
SET properties = properties || '{"dialogOnly": true}'::jsonb,
    updated_at = NOW()
WHERE model_name = 'gemini-3.1-flash-tts-preview';

-- Sanity check: count voices after update
DO $$
DECLARE
  chirp3_count INT;
BEGIN
  SELECT jsonb_array_length(capabilities->'voices') INTO chirp3_count
  FROM cfg_models
  WHERE model_name = 'google/tts-chirp3';

  IF chirp3_count < 24 THEN
    RAISE EXCEPTION 'Expected google/tts-chirp3 to have at least 24 voices after this migration, got %', chirp3_count;
  END IF;
END $$;

COMMIT;
