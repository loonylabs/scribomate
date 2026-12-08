-- Add 'agent-book-creation' to the export_type check constraint
-- This enables the AI Agent pipeline to create jobs in sys_jobs_export

ALTER TABLE "public"."sys_jobs_export"
  DROP CONSTRAINT IF EXISTS "sys_jobs_export_export_type_check";

ALTER TABLE "public"."sys_jobs_export"
  ADD CONSTRAINT "sys_jobs_export_export_type_check"
  CHECK (("export_type" = ANY (ARRAY[
    'pdf'::text,
    'epub'::text,
    'docx'::text,
    'section-audio'::text,
    'book-audio'::text,
    'section-image'::text,
    'protagonist-image'::text,
    'character-image'::text,
    'moment-video'::text,
    'story-video'::text,
    'thumbnail'::text,
    'karaoke-timestamps'::text,
    'section-translation'::text,
    'translated-section-audio'::text,
    'section-image-variant'::text,
    'agent-book-creation'::text
  ])));
