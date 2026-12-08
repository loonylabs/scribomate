-- ============================================================================
-- Migration: Channel Cover Foundation
-- Story: ch01_channel-cover-foundation
--
-- Purpose:
-- 1. Extend allowed_mime_types of featured-book-assets bucket to accept images
--    (image/jpeg, image/png, image/webp). The previous bucket config rejected
--    image uploads with HTTP 500, blocking cover uploads from the Admin CMS.
-- 2. Add public_cover_url column to cms_channel_books so cover URLs can be
--    persisted (previously only kept in local React state and lost on reload).
-- ============================================================================

-- STEP 1: Extend bucket MIME types
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/x-m4a',
  'image/jpeg', 'image/png', 'image/webp'
]::text[]
WHERE id = 'featured-book-assets';

-- STEP 2: Add cover URL column (idempotent)
ALTER TABLE cms_channel_books
  ADD COLUMN IF NOT EXISTS public_cover_url TEXT DEFAULT NULL;

COMMENT ON COLUMN cms_channel_books.public_cover_url IS
  'Public URL to cover image (16:9) in featured-book-assets bucket. Used for channel card thumbnails and OG-Image of book detail page.';
