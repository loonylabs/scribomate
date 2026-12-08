-- ============================================================================
-- Migration: TTV Infrastructure - Storage Bucket for Generated Videos
-- Version: 20260204110000
-- Date: 2026-02-04
--
-- Purpose:
-- 1. Create exp-book-videos storage bucket for AI-generated moment videos
--
-- Storage path convention: {user_id}/{book_id}/sections/{section_id}/moments/{moment_id}.mp4
-- File limits: 500MB (videos are larger than images), MP4 only
--
-- Related Stories:
-- - TTV Integration: Text-to-Video with Google Veo
-- - Export Studio: AI Video Mode
--
-- Notes:
-- - Veo models are not stored in cfg_models (handled directly by TTV middleware)
-- - Video pricing is per-second (15,000 credits/second ≈ $0.15/s)
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create exp-book-videos storage bucket
-- Used for: AI-generated moment videos (per-moment videos)
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exp-book-videos',
  'exp-book-videos',
  false,  -- Private bucket, access via signed URLs only
  524288000,  -- 500MB limit per file (videos are larger)
  ARRAY['video/mp4']
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- STEP 2: RLS Policies for exp-book-videos bucket
-- Note: Upload is done server-side via service_role, so no INSERT policy needed
-- for regular users. We only allow authenticated users to read/delete their own.
-- Using DO blocks to make this idempotent (skip if policy already exists).
-- -----------------------------------------------------------------------------

-- Policy: Users can read their own videos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users can read own book videos'
  ) THEN
    CREATE POLICY "Users can read own book videos"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
      bucket_id = 'exp-book-videos'
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
  END IF;
END $$;

-- Policy: Users can delete their own videos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users can delete own book videos'
  ) THEN
    CREATE POLICY "Users can delete own book videos"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
      bucket_id = 'exp-book-videos'
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- STEP 3: Update sys_jobs_export CHECK constraint to allow 'moment-video'
-- The existing constraint only allows: pdf, epub, docx, section-audio,
-- book-audio, section-image, protagonist-image, character-image
-- We need to add 'moment-video' to support TTV job creation
-- -----------------------------------------------------------------------------

-- Drop existing constraint
ALTER TABLE "public"."sys_jobs_export"
  DROP CONSTRAINT IF EXISTS "sys_jobs_export_export_type_check";

-- Add updated constraint WITH moment-video
ALTER TABLE "public"."sys_jobs_export"
  ADD CONSTRAINT "sys_jobs_export_export_type_check"
  CHECK (("export_type" = ANY (ARRAY[
    'pdf'::text,
    'epub'::text,
    'docx'::text,
    'section-audio'::text,
    'book-audio'::text,
    'section-image'::text,
    'protagonist-image'::text,
    'character-image'::text,
    'moment-video'::text
  ])));

-- -----------------------------------------------------------------------------
-- Verification Query (uncomment to test locally)
-- -----------------------------------------------------------------------------

-- SELECT id, name, public, file_size_limit, allowed_mime_types
-- FROM storage.buckets WHERE id = 'exp-book-videos';

-- SELECT policyname, cmd, qual
-- FROM pg_policies
-- WHERE tablename = 'objects' AND policyname LIKE '%video%';

-- Check constraint update:
-- SELECT conname, pg_get_constraintdef(oid)
-- FROM pg_constraint
-- WHERE conname = 'sys_jobs_export_export_type_check';
