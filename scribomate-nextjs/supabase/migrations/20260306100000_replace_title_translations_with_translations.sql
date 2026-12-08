-- Migration: Replace title_translations with unified translations column on cnt_books
--
-- Migrates from flat title_translations { "en": "Title" }
-- to structured translations { "en": { "title": "Title", "translatedAt": "..." } }
-- matching the cnt_book_sections.translations pattern.
--
-- Structure: Record<locale, { title, description?, seoMeta?: { title?, description?, keywords? }, translatedAt }>

-- 1. Add new translations column
ALTER TABLE "public"."cnt_books"
  ADD COLUMN IF NOT EXISTS "translations" jsonb DEFAULT '{}'::jsonb;

COMMENT ON COLUMN "public"."cnt_books"."translations" IS
  'Per-locale book translations. Structure: { "en": { "title": "...", "description": "...", "seoMeta": { "title": "...", "description": "...", "keywords": [...] }, "translatedAt": "ISO8601" } }';

-- 2. Migrate existing title_translations data into new structure
UPDATE "public"."cnt_books"
SET "translations" = (
  SELECT COALESCE(
    jsonb_object_agg(
      key,
      jsonb_build_object(
        'title', value,
        'translatedAt', now()::text
      )
    ),
    '{}'::jsonb
  )
  FROM jsonb_each_text("title_translations")
)
WHERE "title_translations" IS NOT NULL
  AND "title_translations" != '{}'::jsonb;

-- 3. Drop old column
ALTER TABLE "public"."cnt_books"
  DROP COLUMN IF EXISTS "title_translations";
