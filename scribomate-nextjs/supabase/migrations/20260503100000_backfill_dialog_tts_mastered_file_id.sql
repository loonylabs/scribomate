-- Backfill masteredFileId into sys_jobs_export.metadata for completed
-- dialog-TTS (multi-speaker) jobs. The dialog route was not persisting this
-- field, causing the internal proxy to return 404 when Remotion tried to
-- load mastered audio during story-video render. The current canonical
-- masteredStoragePath lives in cnt_book_sections.translations[locale].ttsAudio.
UPDATE sys_jobs_export je
SET metadata = je.metadata || jsonb_build_object(
  'masteredFileId',
  COALESCE(
    cbs.translations->'de'->'ttsAudio'->>'masteredStoragePath',
    cbs.translations->'en'->'ttsAudio'->>'masteredStoragePath'
  )
)
FROM cnt_book_sections cbs
WHERE je.export_type  = 'section-audio'
  AND je.status       = 'COMPLETED'
  AND je.section_id   = cbs.id
  AND (je.metadata->>'masteredFileId') IS NULL
  AND (je.metadata->'audio'->>'tts_voice') = 'multi-speaker'
  AND (
    (cbs.translations->'de'->'ttsAudio'->>'masteredStoragePath') IS NOT NULL
    OR (cbs.translations->'en'->'ttsAudio'->>'masteredStoragePath') IS NOT NULL
  );
