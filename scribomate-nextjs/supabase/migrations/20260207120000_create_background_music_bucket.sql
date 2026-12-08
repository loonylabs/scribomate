-- ============================================================================
-- Migration: Background Music Storage Bucket
-- Version: 20260207120000
-- Date: 2026-02-07
--
-- Purpose:
-- 1. Create 'background-music' storage bucket for timeline music clips
--
-- Storage structure: {category}/{filename}.mp3
-- - Categories defined by directory structure (cinematic/, ambient/, upbeat/)
-- - No database mapping needed (read directly from bucket)
-- - Public bucket (all users can read, admin uploads via service_role)
--
-- File limits: 50MB per file, audio formats (mp3, wav, ogg)
--
-- Related Features:
-- - Timeline Editor: Music Track
-- - Export Studio: Background Music
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create background-music storage bucket
-- Used for: Background music audio files for timeline editor
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'background-music',
  'background-music',
  true,  -- Public bucket, accessible by all users
  52428800,  -- 50MB limit per file (music files are larger than SFX)
  ARRAY['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp3']
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- STEP 2: RLS Policies for background-music bucket
-- Public READ access for all authenticated users
-- UPLOAD/DELETE restricted to service_role (admin only)
-- -----------------------------------------------------------------------------

-- Policy: All authenticated users can read background music
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Public read access to background music'
  ) THEN
    CREATE POLICY "Public read access to background music"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (bucket_id = 'background-music');
  END IF;
END $$;

-- Note: No INSERT/UPDATE/DELETE policies for regular users.
-- Admin uploads are done via service_role key (bypasses RLS).
