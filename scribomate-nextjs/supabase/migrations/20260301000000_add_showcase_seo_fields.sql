-- Migration: Add showcase SEO fields to cnt_books
-- Story: sc01_showcase-foundation
--
-- Adds slug and seo_description columns for the public showcase system.
-- slug: URL-friendly identifier for public book pages (/showcase/[slug])
-- seo_description: Meta description for SEO (og:description, meta description)

-- Add SEO fields to cnt_books
ALTER TABLE public.cnt_books
ADD COLUMN IF NOT EXISTS slug VARCHAR(255),
ADD COLUMN IF NOT EXISTS seo_description TEXT;

-- Unique index on slug (only for non-null values)
-- This allows multiple books to have NULL slugs, but non-null slugs must be unique
CREATE UNIQUE INDEX IF NOT EXISTS idx_cnt_books_slug
ON public.cnt_books(slug)
WHERE slug IS NOT NULL;

-- Comments for documentation
COMMENT ON COLUMN public.cnt_books.slug IS 'SEO-friendly URL slug for public books. Must be unique when set. Used in /showcase/[slug] routes.';
COMMENT ON COLUMN public.cnt_books.seo_description IS 'Meta description for SEO. Used in og:description and meta description tags. Ideal length: 150-160 chars.';
