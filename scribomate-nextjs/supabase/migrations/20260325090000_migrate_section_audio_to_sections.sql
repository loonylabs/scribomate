-- Migration: Migrate section-audio canonical state to cnt_book_sections (AUD01)
--
-- Populates cnt_book_sections.translations[bookLanguage].ttsAudio
-- from the latest COMPLETED section-audio job per section.
--
-- The translations JSONB column already exists — no schema change needed.
-- After code deploy (write-back active), run this to backfill historical data.
--
-- Idempotent: skips sections where existing ttsAudio.generatedAt >= job.completed_at.
-- Only migrates jobs with a valid file_url.

DO $$
DECLARE
  r RECORD;
  book_language TEXT;
  existing_translations JSONB;
  existing_locale_entry JSONB;
  tts_audio_entry JSONB;
  updated_translations JSONB;
  storage_path TEXT;
BEGIN
  -- For each section: find the latest COMPLETED section-audio job
  FOR r IN
    SELECT DISTINCT ON (j.section_id)
      j.id           AS job_id,
      j.section_id,
      j.book_id,
      j.file_url,
      j.metadata,
      j.completed_at,
      j.file_size_bytes
    FROM sys_jobs_export j
    WHERE j.export_type = 'section-audio'
      AND j.status = 'COMPLETED'
      AND j.file_url IS NOT NULL
      AND j.section_id IS NOT NULL
    ORDER BY j.section_id, j.completed_at DESC
  LOOP
    -- Get book language (stored in book_data JSONB as book_data -> 'book' -> 'language')
    SELECT book_data -> 'book' ->> 'language' INTO book_language
    FROM cnt_books
    WHERE id = r.book_id;

    IF book_language IS NULL THEN
      book_language := 'de'; -- Fallback
    END IF;

    -- Read existing translations
    SELECT COALESCE(translations, '{}'::jsonb)
    INTO existing_translations
    FROM cnt_book_sections
    WHERE id = r.section_id;

    -- Check: if ttsAudio already exists and is newer, skip
    existing_locale_entry := COALESCE(existing_translations -> book_language, '{}'::jsonb);
    IF (existing_locale_entry -> 'ttsAudio' -> 'generatedAt') IS NOT NULL
       AND (existing_locale_entry -> 'ttsAudio' ->> 'generatedAt') >= to_char(r.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    THEN
      CONTINUE; -- Already have newer or equal data
    END IF;

    -- Extract storagePath from metadata storage ref (if available), else use file_url as fallback
    storage_path := COALESCE(
      r.metadata -> 'storage' ->> 'path',
      r.file_url
    );

    -- Build ttsAudio JSONB entry
    tts_audio_entry := jsonb_build_object(
      'storagePath',     storage_path,
      'downloadUrl',     r.file_url,
      'audioDurationMs', COALESCE(
                           (r.metadata -> 'audio' ->> 'audio_duration_ms')::bigint,
                           (r.metadata -> 'audio' ->> 'duration_ms')::bigint,
                           0
                         ),
      'ttsModel',        COALESCE(r.metadata -> 'audio' ->> 'tts_model', 'unknown'),
      'ttsVoice',        COALESCE(r.metadata -> 'audio' ->> 'tts_voice', 'unknown'),
      'generatedAt',     to_char(r.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );

    -- Merge: preserve existing locale entry fields, only set ttsAudio
    updated_translations := existing_translations || jsonb_build_object(
      book_language,
      existing_locale_entry || jsonb_build_object('ttsAudio', tts_audio_entry)
    );

    -- Write back to section
    UPDATE cnt_book_sections
    SET translations = updated_translations
    WHERE id = r.section_id;

  END LOOP;
END $$;

-- Verify: count sections that now have source-locale ttsAudio
SELECT COUNT(*) AS sections_with_migrated_audio
FROM cnt_book_sections s
JOIN cnt_books b ON b.id = s.book_id
WHERE s.translations -> (b.book_data -> 'book' ->> 'language') -> 'ttsAudio' IS NOT NULL;
