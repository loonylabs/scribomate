-- Migration: Fix ttsAudio.storagePath values that contain full proxy URLs instead of fileIds
--
-- Background: In the first deployment, ttsAudio.storagePath was stored as a full proxy URL
-- (e.g. "http://127.0.0.1:3000/api/storage/proxy?id=1abc&provider=google_drive")
-- instead of just the Google Drive fileId ("1abc").
-- This migration extracts the fileId from these legacy entries.

UPDATE cnt_book_sections
SET translations = COALESCE(
  (
    SELECT jsonb_object_agg(
      locale_key,
      CASE
        WHEN locale_value -> 'ttsAudio' ->> 'storagePath' LIKE '%/api/storage/proxy?%'
        THEN jsonb_set(
          locale_value,
          '{ttsAudio,storagePath}',
          to_jsonb(
            substring(
              locale_value -> 'ttsAudio' ->> 'storagePath'
              FROM 'id=([^&]+)'
            )
          )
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
    WHERE locale_value -> 'ttsAudio' ->> 'storagePath' LIKE '%/api/storage/proxy?%'
  );
