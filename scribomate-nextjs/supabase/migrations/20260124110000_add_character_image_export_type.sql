-- Migration: Add character-image export type
-- Extends sys_jobs_export to support multi-character image generation
-- Part of Multi-Character Illustration Feature

-- Drop existing constraint
ALTER TABLE "public"."sys_jobs_export"
  DROP CONSTRAINT IF EXISTS "sys_jobs_export_export_type_check";

-- Add updated constraint with character-image type
ALTER TABLE "public"."sys_jobs_export"
  ADD CONSTRAINT "sys_jobs_export_export_type_check"
  CHECK (("export_type" = ANY (ARRAY[
    'pdf'::"text",
    'epub'::"text",
    'docx'::"text",
    'section-audio'::"text",
    'book-audio'::"text",
    'section-image'::"text",
    'protagonist-image'::"text",
    'character-image'::"text"
  ])));

-- Add comment
COMMENT ON CONSTRAINT "sys_jobs_export_export_type_check" ON "public"."sys_jobs_export"
  IS 'Allowed export types: pdf, epub, docx, section-audio, book-audio, section-image, protagonist-image, character-image';
