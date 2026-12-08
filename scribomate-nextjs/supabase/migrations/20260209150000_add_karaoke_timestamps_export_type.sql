-- -----------------------------------------------------------------------------
-- Migration: Add 'karaoke-timestamps' to sys_jobs_export export_type CHECK constraint
-- -----------------------------------------------------------------------------
-- karaoke-timestamps: Word-level timestamp extraction via Whisper STT.
-- Used for karaoke-style word-by-word subtitle highlighting in video export.
-- Timestamps are stored in the metadata JSONB column (no storage bucket needed).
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
    'thumbnail'::text,
    'karaoke-timestamps'::text
  ])));
