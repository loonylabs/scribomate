-- Add 'audio-master' to sys_jobs_export.export_type check constraint
-- Required for the Audio Mastering feature (AM02 — POST /api/exports/audio-master/initiate).
--
-- The TypeScript ExportType union and the EXPORT_CONFIG entry shipped with
-- AM02; this migration aligns the database CHECK constraint so job INSERTs
-- with `export_type='audio-master'` are accepted.

ALTER TABLE sys_jobs_export
  DROP CONSTRAINT sys_jobs_export_export_type_check;

ALTER TABLE sys_jobs_export
  ADD CONSTRAINT sys_jobs_export_export_type_check
  CHECK (export_type = ANY (ARRAY[
    'pdf'::text,
    'epub'::text,
    'section-audio'::text,
    'book-audio'::text,
    'section-image'::text,
    'section-image-variant'::text,
    'section-image-masking'::text,
    'character-image'::text,
    'character-image-variant'::text,
    'moment-video'::text,
    'story-video'::text,
    'thumbnail'::text,
    'thumbnail-compose'::text,
    'karaoke-timestamps'::text,
    'section-translation'::text,
    'translated-section-audio'::text,
    'user-video'::text,
    'user-audio'::text,
    'agent-book-creation'::text,
    'agent-book-pipeline'::text,
    'agent-export-studio-pipeline'::text,
    'agent-timeline-pipeline'::text,
    'voice-timeline'::text,
    'audio-asset-sfx'::text,
    'audio-asset-music'::text,
    'audio-master'::text
  ]));
