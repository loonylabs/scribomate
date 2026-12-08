-- ============================================================================
-- Migration: Add Featured Book Public Assets
-- Version: 20260303
-- Date: 2026-03-03
--
-- Purpose:
-- 1. Add columns to cms_channel_books for public asset URLs and SEO keywords
-- 2. Create public bucket 'featured-book-assets' for PDF and audio files
--    that can be accessed by unauthenticated users (featured book preview)
--
-- Bucket Details:
-- - Public read access (no signed URLs needed)
-- - Files served via: {SUPABASE_URL}/storage/v1/object/public/featured-book-assets/{path}
-- - Upload path pattern: {channelName}/{slug}/book.pdf, {channelName}/{slug}/audio.mp3
-- - Max 50MB per file (for full-book audio)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Add columns to cms_channel_books
-- -----------------------------------------------------------------------------

ALTER TABLE cms_channel_books
  ADD COLUMN IF NOT EXISTS public_pdf_url TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS public_audio_url TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS seo_keywords TEXT[] DEFAULT NULL;

COMMENT ON COLUMN cms_channel_books.public_pdf_url IS 'Public URL to exported PDF in featured-book-assets bucket (for featured book preview)';
COMMENT ON COLUMN cms_channel_books.public_audio_url IS 'Public URL to combined audio in featured-book-assets bucket (for featured book preview)';
COMMENT ON COLUMN cms_channel_books.seo_keywords IS 'SEO keywords/tags for the book detail page';

-- -----------------------------------------------------------------------------
-- STEP 2: Create public bucket for featured book assets (PDF + Audio)
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'featured-book-assets',
  'featured-book-assets',
  true,  -- PUBLIC bucket - no auth required for read
  52428800,  -- 50 MB max per file
  ARRAY['application/pdf', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/x-m4a']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- STEP 3: Add RLS policy for public read access
-- Public buckets still need a SELECT policy for anonymous access
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can read featured-book-assets" ON storage.objects;
CREATE POLICY "Anyone can read featured-book-assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'featured-book-assets');

-- Only service role can insert/update/delete (admin uploads via CMS UI)
-- No INSERT/UPDATE/DELETE policies = only service role can modify
