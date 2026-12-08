-- ============================================================================
-- Migration: Overlay Effects Storage Bucket
-- Version: 20260208120000
-- Date: 2026-02-08
--
-- Purpose:
-- 1. Create 'overlay-effects' storage bucket for timeline overlay images
--
-- Storage structure: {category}/{filename}.png
-- - Categories defined by directory structure (sparkles/, stars/, confetti/, frames/)
-- - No database mapping needed (read directly from bucket)
-- - Public bucket (all users can read, admin uploads via service_role)
--
-- File limits: 5MB per file, image formats (png, webp, svg)
--
-- Related Features:
-- - Timeline Editor: Overlay Track
-- - Export Studio: Visual Overlays
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create overlay-effects storage bucket
-- Used for: Transparent overlay images (PNG/WebP) for timeline editor
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'overlay-effects',
  'overlay-effects',
  true,  -- Public bucket, accessible by all users
  5242880,  -- 5MB limit per file
  ARRAY['image/png', 'image/webp', 'image/svg+xml']
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- STEP 2: RLS Policies for overlay-effects bucket
-- Public READ access for all authenticated users
-- UPLOAD/DELETE restricted to service_role (admin only)
-- -----------------------------------------------------------------------------

-- Policy: All authenticated users can read overlay effects
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Public read access to overlay effects'
  ) THEN
    CREATE POLICY "Public read access to overlay effects"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (bucket_id = 'overlay-effects');
  END IF;
END $$;

-- Note: No INSERT/UPDATE/DELETE policies for regular users.
-- Admin uploads are done via service_role key (bypasses RLS).
