-- ============================================================================
-- Migration: TTS Gemini 3.1 Consolidation
-- Version: 20260418120000
-- Date:    2026-04-18
--
-- Purpose: Consolidate Single-Voice + Multi-Voice TTS onto a single model
--          (gemini-3.1-flash-tts-preview). Drops Fenrir from the catalog
--          (gender-drift), renames inline audio tags to the official Gemini
--          3.1 names, normalizes legacy single-voice voice IDs to bare names
--          (where a Gemini equivalent exists), and marks all old TTS models
--          as inactive so the new selector hides them. Old MP3s remain
--          playable — only NEW exports are restricted to 3.1.
--
-- Sections:
--   5a) Tag rename in voice_assignments.segments[].turns[].suggestedTags
--   5b) Fenrir → Orus hard remap across all voice_config columns
--   5c) Single-voice ttsVoice normalization (Chirp3-HD long form → bare name)
--   5d) Inactive flag on legacy tts cfg_models entries
--
-- Related:
--   - src/lib/voice/constants.ts (catalog source of truth)
--   - MULTI_VOICE_V2.md (internal wiki, not published)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 5a) Inline audio tag rename in cnt_book_sections.voice_assignments
--
-- Old → New: 'sigh' → 'sighs', 'whispering' → 'whispers',
--            'laughing' → 'laughs' (collapses with existing 'laughs'),
--            'short pause' → 'pause'. 'shouting' unchanged.
-- Only `segments[].turns[].suggestedTags` arrays are touched. stylePrompt
-- prose and the narrative section content remain untouched.
-- ----------------------------------------------------------------------------

WITH tag_map(old_tag, new_tag) AS (
  VALUES
    ('sigh',        'sighs'),
    ('whispering',  'whispers'),
    ('laughing',    'laughs'),
    ('short pause', 'pause')
),
-- Find every (section, segment-index, turn-index) triple whose suggestedTags
-- contain at least one old tag. Use jsonb_path_query for fan-out.
candidates AS (
  SELECT
    s.id AS section_id,
    seg.idx::int AS seg_idx,
    turn.idx::int AS turn_idx,
    turn.value AS turn_value
  FROM cnt_book_sections s,
       jsonb_array_elements(s.voice_assignments->'segments') WITH ORDINALITY seg(value, idx),
       jsonb_array_elements(seg.value->'turns') WITH ORDINALITY turn(value, idx)
  WHERE s.voice_assignments IS NOT NULL
    AND s.voice_assignments ? 'segments'
    AND turn.value ? 'suggestedTags'
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(turn.value->'suggestedTags') t
      JOIN tag_map ON tag_map.old_tag = t
    )
),
-- Compute the rewritten suggestedTags array per turn (rename + dedupe).
rewritten AS (
  SELECT
    c.section_id,
    c.seg_idx,
    c.turn_idx,
    (
      SELECT jsonb_agg(DISTINCT new_t ORDER BY new_t)
      FROM jsonb_array_elements_text(c.turn_value->'suggestedTags') AS old_t
      LEFT JOIN tag_map ON tag_map.old_tag = old_t
      CROSS JOIN LATERAL (SELECT COALESCE(tag_map.new_tag, old_t) AS new_t) x
    ) AS new_tags
  FROM candidates c
),
-- Aggregate turn-level patches per segment (intermediate step — PostgreSQL
-- forbids nested aggregate calls, so build the section_patch in two passes).
per_segment AS (
  SELECT
    r.section_id,
    r.seg_idx,
    jsonb_object_agg((r.turn_idx - 1)::text, r.new_tags) AS turn_patch
  FROM rewritten r
  GROUP BY r.section_id, r.seg_idx
),
-- Aggregate segment-level patches per section.
section_updates AS (
  SELECT
    p.section_id,
    jsonb_object_agg((p.seg_idx - 1)::text, p.turn_patch) AS section_patch
  FROM per_segment p
  GROUP BY p.section_id
)
-- Patch turn-by-turn via nested jsonb_set.
UPDATE cnt_book_sections s
SET voice_assignments = (
  SELECT jsonb_set(
    s.voice_assignments,
    '{segments}',
    (
      SELECT jsonb_agg(
        CASE
          WHEN su.section_patch ? (seg_idx - 1)::text THEN
            jsonb_set(
              seg_value,
              '{turns}',
              (
                SELECT jsonb_agg(
                  CASE
                    WHEN (su.section_patch->((seg_idx - 1)::text)) ? (turn_idx - 1)::text THEN
                      jsonb_set(turn_value, '{suggestedTags}',
                        (su.section_patch->((seg_idx - 1)::text)->((turn_idx - 1)::text)))
                    ELSE turn_value
                  END
                  ORDER BY turn_idx
                )
                FROM jsonb_array_elements(seg_value->'turns') WITH ORDINALITY turn(turn_value, turn_idx)
              )
            )
          ELSE seg_value
        END
        ORDER BY seg_idx
      )
      FROM jsonb_array_elements(s.voice_assignments->'segments') WITH ORDINALITY seg(seg_value, seg_idx)
    )
  )
  FROM section_updates su
  WHERE su.section_id = s.id
)
WHERE EXISTS (SELECT 1 FROM section_updates su WHERE su.section_id = s.id);

-- Sanity-check: zero rows should still contain old tag strings post-migration.
DO $$
DECLARE
  leak INT;
BEGIN
  SELECT COUNT(*) INTO leak
  FROM cnt_book_sections s,
       jsonb_array_elements(COALESCE(s.voice_assignments->'segments', '[]'::jsonb)) seg,
       jsonb_array_elements(COALESCE(seg->'turns', '[]'::jsonb)) turn,
       jsonb_array_elements_text(COALESCE(turn->'suggestedTags', '[]'::jsonb)) t
  WHERE t IN ('sigh', 'whispering', 'laughing', 'short pause');
  IF leak > 0 THEN
    RAISE EXCEPTION 'Tag migration leaked % old-tag references in suggestedTags', leak;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5b) Fenrir → Orus hard remap
--
-- User decision (2026-04-18): single-user environment, hard-remap is safer
-- than null-and-recompute. Touches every voice_config + voice_assignments
-- location where 'Fenrir' could be stored.
-- ----------------------------------------------------------------------------

-- Books — narrator
UPDATE cnt_books
SET voice_config = jsonb_set(voice_config, '{narrator,voiceName}', '"Orus"')
WHERE voice_config #>> '{narrator,voiceName}' = 'Fenrir';

-- Books — adhocSpeakers[].voiceName
UPDATE cnt_books b
SET voice_config = jsonb_set(
  b.voice_config,
  '{adhocSpeakers}',
  (
    SELECT jsonb_agg(
      CASE WHEN sp->>'voiceName' = 'Fenrir'
           THEN jsonb_set(sp, '{voiceName}', '"Orus"')
           ELSE sp END
    )
    FROM jsonb_array_elements(b.voice_config->'adhocSpeakers') sp
  )
)
WHERE b.voice_config ? 'adhocSpeakers'
  AND b.voice_config @? '$.adhocSpeakers[*] ? (@.voiceName == "Fenrir")';

-- Series — narratorDefault + characterDefaults
UPDATE cnt_series
SET voice_config = jsonb_set(voice_config, '{narratorDefault,voiceName}', '"Orus"')
WHERE voice_config #>> '{narratorDefault,voiceName}' = 'Fenrir';

UPDATE cnt_series s
SET voice_config = jsonb_set(
  s.voice_config,
  '{characterDefaults}',
  (
    SELECT jsonb_agg(
      CASE WHEN d->>'voiceName' = 'Fenrir'
           THEN jsonb_set(d, '{voiceName}', '"Orus"')
           ELSE d END
    )
    FROM jsonb_array_elements(s.voice_config->'characterDefaults') d
  )
)
WHERE s.voice_config ? 'characterDefaults'
  AND s.voice_config @? '$.characterDefaults[*] ? (@.voiceName == "Fenrir")';

-- Worlds — same shape as series
UPDATE cnt_worlds
SET voice_config = jsonb_set(voice_config, '{narratorDefault,voiceName}', '"Orus"')
WHERE voice_config #>> '{narratorDefault,voiceName}' = 'Fenrir';

UPDATE cnt_worlds w
SET voice_config = jsonb_set(
  w.voice_config,
  '{characterDefaults}',
  (
    SELECT jsonb_agg(
      CASE WHEN d->>'voiceName' = 'Fenrir'
           THEN jsonb_set(d, '{voiceName}', '"Orus"')
           ELSE d END
    )
    FROM jsonb_array_elements(w.voice_config->'characterDefaults') d
  )
)
WHERE w.voice_config ? 'characterDefaults'
  AND w.voice_config @? '$.characterDefaults[*] ? (@.voiceName == "Fenrir")';

-- Entities — single voiceName
UPDATE cnt_entities
SET voice_config = jsonb_set(voice_config, '{voiceName}', '"Orus"')
WHERE voice_config ->> 'voiceName' = 'Fenrir';

-- Sections — voice_assignments.speakers[].voiceName
UPDATE cnt_book_sections sec
SET voice_assignments = jsonb_set(
  sec.voice_assignments,
  '{speakers}',
  (
    SELECT jsonb_agg(
      CASE WHEN sp->>'voiceName' = 'Fenrir'
           THEN jsonb_set(sp, '{voiceName}', '"Orus"')
           ELSE sp END
    )
    FROM jsonb_array_elements(sec.voice_assignments->'speakers') sp
  )
)
WHERE sec.voice_assignments ? 'speakers'
  AND sec.voice_assignments @? '$.speakers[*] ? (@.voiceName == "Fenrir")';

-- Sanity-check: zero remaining 'Fenrir' values across all voice_config tables.
DO $$
DECLARE
  total INT := 0;
  c INT;
BEGIN
  SELECT COUNT(*) INTO c FROM cnt_books    WHERE voice_config::text LIKE '%"Fenrir"%';   total := total + c;
  SELECT COUNT(*) INTO c FROM cnt_series   WHERE voice_config::text LIKE '%"Fenrir"%';   total := total + c;
  SELECT COUNT(*) INTO c FROM cnt_worlds   WHERE voice_config::text LIKE '%"Fenrir"%';   total := total + c;
  SELECT COUNT(*) INTO c FROM cnt_entities WHERE voice_config::text LIKE '%"Fenrir"%';   total := total + c;
  SELECT COUNT(*) INTO c FROM cnt_book_sections WHERE voice_assignments::text LIKE '%"Fenrir"%'; total := total + c;
  IF total > 0 THEN
    RAISE EXCEPTION 'Fenrir remap incomplete: % rows still reference Fenrir', total;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5c) Single-voice ttsVoice normalization (Chirp3-HD long → bare name)
--
-- Chirp3-HD voice IDs share names with Gemini 3.1 (Aoede, Kore, Puck, …),
-- so we can rewrite 'de-DE-Chirp3-HD-Aoede' → 'Aoede' for those entries.
-- Studio/Neural2/Standard voice IDs (e.g. 'de-DE-Studio-C') have no Gemini
-- equivalent and are LEFT UNCHANGED — those rows remain legacy artifacts.
-- ttsModel is intentionally preserved on all rows for audit.
-- Fenrir was just removed in 5b but historic Chirp3-HD-Fenrir entries can
-- still appear in ttsAudio.ttsVoice (those were single-voice generations,
-- separate from voice_config). We map 'Chirp3-HD-Fenrir' → 'Orus' for
-- consistency with the voice_config remap.
-- ----------------------------------------------------------------------------

-- Locale 'de'
UPDATE cnt_book_sections s
SET translations = jsonb_set(
  s.translations,
  '{de,ttsAudio,ttsVoice}',
  to_jsonb(
    CASE
      WHEN (s.translations #>> '{de,ttsAudio,ttsVoice}') = 'de-DE-Chirp3-HD-Fenrir' THEN 'Orus'
      ELSE regexp_replace(
        s.translations #>> '{de,ttsAudio,ttsVoice}',
        '^[a-z]{2}-[A-Z]{2}-Chirp3-HD-([A-Za-z]+)$',
        '\1'
      )
    END
  )
)
WHERE s.translations #>> '{de,ttsAudio,ttsVoice}' ~ '^[a-z]{2}-[A-Z]{2}-Chirp3-HD-';

-- Locale 'en'
UPDATE cnt_book_sections s
SET translations = jsonb_set(
  s.translations,
  '{en,ttsAudio,ttsVoice}',
  to_jsonb(
    CASE
      WHEN (s.translations #>> '{en,ttsAudio,ttsVoice}') = 'en-US-Chirp3-HD-Fenrir' THEN 'Orus'
      ELSE regexp_replace(
        s.translations #>> '{en,ttsAudio,ttsVoice}',
        '^[a-z]{2}-[A-Z]{2}-Chirp3-HD-([A-Za-z]+)$',
        '\1'
      )
    END
  )
)
WHERE s.translations #>> '{en,ttsAudio,ttsVoice}' ~ '^[a-z]{2}-[A-Z]{2}-Chirp3-HD-';

-- ----------------------------------------------------------------------------
-- 5d) Mark all legacy single-voice TTS models inactive
--
-- The new TTSVoiceSelectorV2 only shows models without `properties.inactive`.
-- Existing audio playback still works — adapters read ttsModel for display
-- only, not for runtime synthesis.
-- ----------------------------------------------------------------------------

UPDATE cfg_models
SET properties = COALESCE(properties, '{}'::jsonb) || '{"inactive": true}'::jsonb,
    updated_at = NOW()
WHERE model_name IN (
  'google/tts-studio',
  'google/tts-chirp3',
  'google/tts-neural2',
  'google/tts-standard',
  'gemini/tts-flash-kinderbuch',
  'gemini/tts-flash-youngadult',
  'gemini/tts-flash-fairytale',
  'gemini/tts-flash-romance'
);

COMMIT;
