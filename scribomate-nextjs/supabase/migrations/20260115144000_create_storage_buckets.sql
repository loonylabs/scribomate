-- ============================================================================
-- Migration: Create Storage Buckets for Exports
-- ============================================================================
-- Creates the required storage buckets for PDF and audio exports.
-- These buckets were manually created in cloud but missing from migrations.
--
-- Buckets:
--   - exp-book-pdf: PDF exports (private, per-user)
--   - exp-book-audio: TTS audio exports (private, per-user)
--
-- Storage path convention: {user_id}/{book_id}/{filename}
-- ============================================================================

-- Create exp-book-pdf bucket (PDF exports)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exp-book-pdf',
  'exp-book-pdf',
  false,  -- Private bucket, access via signed URLs
  10485760,  -- 10MB limit per file
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- Create exp-book-audio bucket (TTS audio exports)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exp-book-audio',
  'exp-book-audio',
  false,  -- Private bucket, access via signed URLs
  52428800,  -- 50MB limit per file
  ARRAY['audio/mpeg', 'audio/mp3']
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- RLS Policies for exp-book-pdf bucket
-- ============================================================================
-- Note: Files are uploaded via service_role (server-side), so no INSERT policy needed.
-- Users can only SELECT (download) their own files via signed URLs.

-- Policy: Users can read their own PDF exports
CREATE POLICY "Users can read own PDF exports"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'exp-book-pdf'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Policy: Users can delete their own PDF exports
CREATE POLICY "Users can delete own PDF exports"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'exp-book-pdf'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- ============================================================================
-- RLS Policies for exp-book-audio bucket
-- ============================================================================

-- Policy: Users can read their own audio exports
CREATE POLICY "Users can read own audio exports"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'exp-book-audio'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Policy: Users can delete their own audio exports
CREATE POLICY "Users can delete own audio exports"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'exp-book-audio'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Note: COMMENT ON POLICY for storage.objects is not possible (not owner of relation)
