-- Migration: Fix TTS audio downloadUrl in translations JSONB
--
-- Background: ttsAudio.downloadUrl was stored as an absolute URL at write time
-- (e.g. http://127.0.0.1:3000/api/storage/proxy?...) which breaks across environments.
-- The new pattern resolves URLs dynamically from storagePath (GDrive fileId) at read time.
-- This migration removes the stale downloadUrl field from all existing entries.
--
-- Safe to run multiple times (idempotent via jsonb operators).
-- Only affects rows where translations JSONB contains ttsAudio with a downloadUrl.

UPDATE cnt_book_sections
SET translations = COALESCE(
  (
    SELECT jsonb_object_agg(
      locale_key,
      CASE
        WHEN locale_value -> 'ttsAudio' ? 'downloadUrl'
        THEN jsonb_set(
          locale_value,
          '{ttsAudio}',
          (locale_value -> 'ttsAudio') - 'downloadUrl'
        )
        ELSE locale_value
      END
    )
    FROM jsonb_each(translations) AS t(locale_key, locale_value)
  ),
  '{}'::jsonb
)
WHERE translations IS NOT NULL
  AND translations != '{}'::jsonb
  AND EXISTS (
    SELECT 1
    FROM jsonb_each(translations) AS t(locale_key, locale_value)
    WHERE locale_value -> 'ttsAudio' ? 'downloadUrl'
  );
