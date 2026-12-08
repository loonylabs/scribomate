-- ============================================================================
-- Migration: Deactivate remaining legacy TTS providers + clear dialogOnly
-- Version: 20260418130000
-- Date:    2026-04-18
--
-- Follow-up to 20260418120000_tts_gemini31_consolidation. The first pass only
-- deactivated the 8 single-voice / style-preset models that were primary in
-- the UI. Several experimental provider rows remained active (EdenAI bridges,
-- Fish Audio, Inworld, gemini/tts-flash-natural). Per the consolidation goal
-- ("only Gemini 3.1 Flash TTS active"), mark them all inactive.
--
-- Also clears the `dialogOnly: true` flag on `gemini-3.1-flash-tts-preview`
-- (set by 20260417040000 to hide it from the legacy single-voice selector).
-- The new TTSVoiceSelectorV2 doesn't read cfg_models, but any caller that
-- filters "active TTS models" should now see 3.1 as the canonical row.
-- ============================================================================

BEGIN;

-- Deactivate every TTS row that isn't gemini-3.1-flash-tts-preview.
UPDATE cfg_models
SET properties = COALESCE(properties, '{}'::jsonb) || '{"inactive": true}'::jsonb,
    updated_at = NOW()
WHERE model_type = 'tts'
  AND model_name <> 'gemini-3.1-flash-tts-preview'
  AND COALESCE(properties->>'inactive', 'false') <> 'true';

-- Clear the dialogOnly flag — 3.1 is now the canonical TTS row for both
-- single-voice and dialog flows.
UPDATE cfg_models
SET properties = properties - 'dialogOnly',
    updated_at = NOW()
WHERE model_name = 'gemini-3.1-flash-tts-preview'
  AND properties ? 'dialogOnly';

-- Sanity: exactly one TTS row should remain active.
DO $$
DECLARE
  active_count INT;
BEGIN
  SELECT COUNT(*) INTO active_count
  FROM cfg_models
  WHERE model_type = 'tts'
    AND COALESCE(properties->>'inactive', 'false') <> 'true';
  IF active_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 active TTS model after consolidation, found %', active_count;
  END IF;
END $$;

COMMIT;
