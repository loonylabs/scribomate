-- ============================================================================
-- Migration: Add Illustration Style References Public Bucket
-- Version: 20260128
-- Date: 2026-01-28
--
-- Purpose:
-- Create public bucket 'illustration-style-references' for style reference images.
-- Users select a reference image in Export Studio to guide TTI generation style.
--
-- Bucket Details:
-- - Public read access (no signed URLs needed)
-- - Files served via: {SUPABASE_URL}/storage/v1/object/public/illustration-style-references/{filename}
-- - Contains 8 pre-generated style reference images
-- - Approximately 8 images x ~500KB = ~4MB total storage
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create public bucket for style reference images
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'illustration-style-references',
  'illustration-style-references',
  true,  -- PUBLIC bucket - no auth required for read
  5242880,  -- 5 MB max per file
  ARRAY['image/png', 'image/jpeg', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- STEP 2: Add RLS policy for public read access
-- Public buckets still need a SELECT policy for anonymous access
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can read style references" ON storage.objects;
CREATE POLICY "Anyone can read style references"
ON storage.objects FOR SELECT
USING (bucket_id = 'illustration-style-references');

-- Only service role can insert/update/delete (admin uploads via script)
-- No INSERT/UPDATE/DELETE policies = only service role can modify
