-- -----------------------------------------------------------------------------
-- Migration: Add translations JSONB column to cnt_book_sections
--            Add 'section-translation' to sys_jobs_export export_type
-- -----------------------------------------------------------------------------
-- translations: Per-locale translations of section name and content.
-- Structure: { "en": { "name": "...", "content": "...", "translatedAt": "ISO8601",
--   "ttsAudio": null | { storagePath, audioDurationMs, ttsModel, ttsVoice, generatedAt } },
--   "fr": { ... } }
-- Used by the multi-language book export feature (Stories TR01-TR04).
-- -----------------------------------------------------------------------------

-- 1. Add translations JSONB column to cnt_book_sections
ALTER TABLE "public"."cnt_book_sections"
  ADD COLUMN IF NOT EXISTS translations JSONB DEFAULT '{}'::jsonb;

COMMENT ON COLUMN "public"."cnt_book_sections"."translations" IS
  'Per-locale translations of section text. Structure: { "en": { "name": "...", "content": "...", "translatedAt": "ISO8601", "ttsAudio": null | { storagePath, audioDurationMs, ttsModel, ttsVoice, generatedAt } }, "fr": { ... } }';

-- 2. Update sys_jobs_export export_type CHECK constraint to include 'section-translation'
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
    'section-translation'::text
  ])));
