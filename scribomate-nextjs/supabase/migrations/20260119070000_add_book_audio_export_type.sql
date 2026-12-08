-- Add 'book-audio' to allowed export types for full book audio merging
-- This enables the Full Book Audio Export feature

-- Drop existing constraints (both old and new naming conventions)
ALTER TABLE "public"."sys_jobs_export"
  DROP CONSTRAINT IF EXISTS "sys_export_jobs_export_type_check";

ALTER TABLE "public"."sys_jobs_export"
  DROP CONSTRAINT IF EXISTS "sys_jobs_export_export_type_check";

-- Add updated constraint with 'book-audio'
ALTER TABLE "public"."sys_jobs_export"
  ADD CONSTRAINT "sys_jobs_export_export_type_check"
  CHECK (("export_type" = ANY (ARRAY['pdf'::"text", 'epub'::"text", 'docx'::"text", 'section-audio'::"text", 'book-audio'::"text"])));
