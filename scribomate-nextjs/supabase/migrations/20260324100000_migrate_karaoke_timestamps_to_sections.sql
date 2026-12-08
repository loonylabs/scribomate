-- Migration: KAR01/KAR02 — Karaoke Timestamps von sys_jobs_export nach cnt_book_sections
--
-- Hintergrund: Vor KAR01 wurden Word-Timestamps im Job-Metadata-Blob gespeichert
--   sys_jobs_export.metadata.karaoke.sections[].wordTimestamps
--
-- Neuer canonical Speicherort (seit KAR01):
--   cnt_book_sections.translations[locale].karaokeTimestamps
--
-- Diese Migration überträgt alle alten Job-Blobs in die Sections.
-- Idempotent: Sections die bereits karaokeTimestamps haben werden übersprungen.
-- Bei mehreren Jobs pro Section gewinnt der neueste (ORDER BY created_at DESC).

WITH latest_karaoke AS (
  SELECT DISTINCT ON (section_data->>'sectionId')
    section_data->>'sectionId'    AS section_id,
    section_data->>'language'     AS language,
    section_data->'wordTimestamps' AS word_timestamps,
    je.created_at
  FROM sys_jobs_export je,
       jsonb_array_elements(je.metadata->'karaoke'->'sections') AS section_data
  WHERE je.export_type = 'karaoke-timestamps'
    AND je.status = 'COMPLETED'
    AND jsonb_typeof(je.metadata->'karaoke'->'sections') = 'array'
  ORDER BY section_data->>'sectionId', je.created_at DESC
)
UPDATE cnt_book_sections bs
SET translations = bs.translations || jsonb_build_object(
  lk.language,
  COALESCE(bs.translations->lk.language, '{}') || jsonb_build_object(
    'karaokeTimestamps',  lk.word_timestamps,
    'karaokeGeneratedAt', to_char(lk.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  )
)
FROM latest_karaoke lk
WHERE bs.id = lk.section_id::uuid
  -- Idempotenz: nur migrieren wenn noch keine Timestamps vorhanden
  AND (bs.translations->lk.language->'karaokeTimestamps') IS NULL;
