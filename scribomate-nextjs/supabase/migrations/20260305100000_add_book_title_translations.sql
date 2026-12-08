-- Migration: Add title_translations column to cnt_books
-- Stores per-locale book title translations as flat JSONB: { "en": "Title", "fr": "Titre" }

ALTER TABLE "public"."cnt_books"
  ADD COLUMN IF NOT EXISTS "title_translations" jsonb DEFAULT '{}'::jsonb;

COMMENT ON COLUMN "public"."cnt_books"."title_translations" IS
  'Per-locale book title translations. Structure: { "en": "The Hero Awakens", "fr": "L''Aventure Commence" }';
