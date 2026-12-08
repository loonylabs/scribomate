-- -----------------------------------------------------------------------------
-- Migration: Add 'thumbnail' to sys_jobs_export export_type CHECK constraint
-- -----------------------------------------------------------------------------
-- thumbnail: AI-generated book thumbnail image via ExportJobOrchestrator.
-- Previously generated synchronously via /api/ai/thumbnail/generate (no job record).
-- Now uses the same async job pattern as character-image and section-image.
-- Stored in the exp-book-images bucket.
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
    'story-video'::text,
    'thumbnail'::text
  ])));

-- -----------------------------------------------------------------------------
-- Verification (uncomment to test locally)
-- -----------------------------------------------------------------------------
-- SELECT conname, pg_get_constraintdef(oid)
-- FROM pg_constraint
-- WHERE conname = 'sys_jobs_export_export_type_check';
