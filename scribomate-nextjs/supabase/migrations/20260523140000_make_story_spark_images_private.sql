-- ============================================================================
-- Migration: Make story-spark-images bucket private
-- Version: 20260523140000
-- Date: 2026-05-23
--
-- Background:
-- The original create migration (20260523120000) set public=true. At public=true
-- Supabase Storage bypasses RLS entirely — the "Authenticated read access"
-- policy was dead code, the bucket was effectively anonymous-readable.
--
-- This aligns story-spark-images with the rest of the shared-asset buckets
-- which were flipped private in 20260218100000_make_shared_buckets_private.sql
-- (sound-effects, background-music, overlay-effects, etc.).
--
-- After this migration:
--   - Storage objects require authenticated access via signed URLs
--     (createSignedUrl) generated server-side.
--   - The existing RLS policy "Authenticated read access to story-spark-images"
--     becomes the active gate.
--   - Anonymous direct-URL access stops working — frontends must request
--     signed URLs through the API routes.
-- ============================================================================

UPDATE storage.buckets
SET public = false
WHERE id = 'story-spark-images';

-- Note: the RLS policy from migration 20260523120000 is already in place and
-- correct ("Authenticated read access to story-spark-images" ON storage.objects
-- FOR SELECT TO authenticated USING (bucket_id = 'story-spark-images')).
-- No policy changes needed — only the public flag was wrong.
