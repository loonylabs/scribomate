-- Add 'voice-timeline' to the export_type check constraint for multi-voice timeline generation

ALTER TABLE sys_jobs_export DROP CONSTRAINT sys_jobs_export_export_type_check;

ALTER TABLE sys_jobs_export ADD CONSTRAINT sys_jobs_export_export_type_check
  CHECK (export_type = ANY (ARRAY[
    'pdf'::text,
    'epub'::text,
    'docx'::text,
    'section-audio'::text,
    'book-audio'::text,
    'section-image'::text,
    'protagonist-image'::text,
    'character-image'::text,
    'character-image-variant'::text,
    'moment-video'::text,
    'story-video'::text,
    'thumbnail'::text,
    'karaoke-timestamps'::text,
    'section-translation'::text,
    'translated-section-audio'::text,
    'section-image-variant'::text,
    'agent-book-creation'::text,
    'agent-book-pipeline'::text,
    'agent-export-studio-pipeline'::text,
    'agent-timeline-pipeline'::text,
    'user-video'::text,
    'voice-timeline'::text
  ]));
