-- -----------------------------------------------------------------------------
-- Migration: Add 'translated-section-audio' to sys_jobs_export export_type
-- -----------------------------------------------------------------------------
-- Enables batch TTS generation for translated section content.
-- Audio references stored in cnt_book_sections.translations JSONB (ttsAudio field).
-- Part of multi-language book export feature (Story TR03).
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
    'karaoke-timestamps'::text,
    'section-translation'::text,
    'translated-section-audio'::text
  ])));
