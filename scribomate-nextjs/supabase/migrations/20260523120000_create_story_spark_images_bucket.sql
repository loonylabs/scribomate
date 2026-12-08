-- ============================================================================
-- Migration: Story Spark Images Storage Bucket
-- Version: 20260523120000
-- Date: 2026-05-23
--
-- Purpose:
-- Create 'story-spark-images' storage bucket for all Story-Spark hero images.
-- Houses Tonight-mode pitch images today; Cards-mode card images and
-- Classic-mode hero/setting images later.
--
-- Storage structure: {mode}/{id}.webp
--   - pitches/<pitchId>.webp   — Tonight-mode pitch heroes (50 today)
--   - cards/<cardId>.webp      — Cards-mode card faces (38 planned)
--   - heroes/<heroId>.webp     — Classic-mode hero options (8 planned)
--   - settings/<settingId>.webp — Classic-mode setting options (8 planned)
--
-- File limits: 2MB per file, image formats (webp preferred, png allowed for raw uploads)
--
-- Access pattern: Public-bucket flag + RLS restricted to authenticated users.
-- This matches sound-effects bucket (20260206130000) — RLS keeps reads
-- auth-required, but the public flag lets Supabase serve via direct URL
-- (no signed-URL infrastructure needed). Service-role for INSERT/DELETE.
--
-- Related Features:
-- - Story Spark Tonight mode
-- - (Future) Story Spark Cards mode
-- - (Future) Story Spark Classic mode
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create story-spark-images storage bucket
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'story-spark-images',
  'story-spark-images',
  true,  -- Public flag (CDN-friendly); RLS still requires auth (see policy below)
  2097152,  -- 2 MB limit per file
  ARRAY['image/webp', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- STEP 2: RLS Policy — authenticated read only
-- INSERT/UPDATE/DELETE only via service_role (admin uploads)
-- -----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated read access to story-spark-images'
  ) THEN
    CREATE POLICY "Authenticated read access to story-spark-images"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (bucket_id = 'story-spark-images');
  END IF;
END $$;

-- Note: No INSERT/UPDATE/DELETE policies for regular users.
-- Admin uploads are done via service_role key (bypasses RLS).
