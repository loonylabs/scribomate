-- R7: Remove stale export types 'docx' and 'protagonist-image' from CHECK constraint
-- These values are not in the TypeScript ExportType union and are never used by the app.
-- protagonist-image was migrated to character-image in 20260127100000.

-- Safety check: abort if any rows still use these values
DO $$
DECLARE
  stale_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO stale_count
  FROM sys_jobs_export
  WHERE export_type IN ('docx', 'protagonist-image');

  IF stale_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % rows still use stale export types (docx/protagonist-image)', stale_count;
  END IF;
END $$;

-- Recreate constraint with only the 20 values from TypeScript ExportType
ALTER TABLE sys_jobs_export DROP CONSTRAINT sys_jobs_export_export_type_check;

ALTER TABLE sys_jobs_export ADD CONSTRAINT sys_jobs_export_export_type_check
  CHECK (export_type = ANY (ARRAY[
    'pdf'::text,
    'epub'::text,
    'section-audio'::text,
    'book-audio'::text,
    'section-image'::text,
    'section-image-variant'::text,
    'character-image'::text,
    'character-image-variant'::text,
    'moment-video'::text,
    'story-video'::text,
    'thumbnail'::text,
    'karaoke-timestamps'::text,
    'section-translation'::text,
    'translated-section-audio'::text,
    'user-video'::text,
    'agent-book-creation'::text,
    'agent-book-pipeline'::text,
    'agent-export-studio-pipeline'::text,
    'agent-timeline-pipeline'::text,
    'voice-timeline'::text
  ]));
