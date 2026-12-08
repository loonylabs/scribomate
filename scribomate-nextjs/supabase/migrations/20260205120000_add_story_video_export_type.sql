-- -----------------------------------------------------------------------------
-- Migration: Add 'story-video' to sys_jobs_export export_type CHECK constraint
-- -----------------------------------------------------------------------------
-- story-video: Full Remotion server-side MP4 render of the Timeline Editor video.
-- Uses the same exp-book-videos bucket as moment-video.
-- -----------------------------------------------------------------------------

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
    'story-video'::text
  ])));

-- -----------------------------------------------------------------------------
-- Verification (uncomment to test locally)
-- -----------------------------------------------------------------------------
-- SELECT conname, pg_get_constraintdef(oid)
-- FROM pg_constraint
-- WHERE conname = 'sys_jobs_export_export_type_check';
