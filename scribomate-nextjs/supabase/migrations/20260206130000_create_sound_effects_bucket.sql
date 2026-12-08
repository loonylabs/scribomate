-- ============================================================================
-- Migration: Sound Effects Storage Bucket
-- Version: 20260206130000
-- Date: 2026-02-06
--
-- Purpose:
-- 1. Create 'sound-effects' storage bucket for timeline SFX clips
--
-- Storage structure: {category}/{filename}.mp3
-- - Categories defined by directory structure (impacts/, transitions/, ambient/)
-- - No database mapping needed (read directly from bucket)
-- - Public bucket (all users can read, admin uploads via service_role)
--
-- File limits: 10MB per file, audio formats (mp3, wav, ogg)
--
-- Related Features:
-- - Timeline Editor: SFX Track
-- - Export Studio: Audio Effects
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create sound-effects storage bucket
-- Used for: Sound effect audio files for timeline editor
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sound-effects',
  'sound-effects',
  true,  -- Public bucket, accessible by all users
  10485760,  -- 10MB limit per file
  ARRAY['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp3']
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- STEP 2: RLS Policies for sound-effects bucket
-- Public READ access for all authenticated users
-- UPLOAD/DELETE restricted to service_role (admin only)
-- -----------------------------------------------------------------------------

-- Policy: All authenticated users can read sound effects
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Public read access to sound effects'
  ) THEN
    CREATE POLICY "Public read access to sound effects"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (bucket_id = 'sound-effects');
  END IF;
END $$;

-- Note: No INSERT/UPDATE/DELETE policies for regular users.
-- Admin uploads are done via service_role key (bypasses RLS).
