-- Migration: cleanup legacy ttsAudio Supabase URLs
--
-- Before the GDrive storage refactor (pre-2026-02), the TTS export pipeline
-- stored full Supabase signed URLs in translations[lang].ttsAudio.storagePath.
-- These URLs expired after 24 hours and can never be recovered.
--
-- The new pipeline stores bare GDrive file IDs. When the section-audio history
-- endpoint encounters an http(s) string as storagePath it incorrectly builds a
-- MediaRef with kind='gdrive', causing the client to call
--   GET https://www.googleapis.com/drive/v3/files/<supabase-url>
-- which triggers a CORS error and breaks the Export Studio.
--
-- Fix: set ttsAudio = null for every lang entry whose storagePath starts with
-- 'http'. The UI will then show "no audio — please regenerate", which is
-- accurate: the original Supabase files are unreachable.

UPDATE cnt_book_sections
SET translations = (
  SELECT jsonb_object_agg(
    lang_key,
    CASE
      WHEN (lang_val -> 'ttsAudio' ->> 'storagePath') LIKE 'http%'
        THEN jsonb_set(lang_val, '{ttsAudio}', 'null'::jsonb)
      ELSE lang_val
    END
  )
  FROM jsonb_each(translations) AS t(lang_key, lang_val)
)
WHERE translations IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM jsonb_each(translations) AS t(lang_key, lang_val)
    WHERE (lang_val -> 'ttsAudio' ->> 'storagePath') LIKE 'http%'
  );
