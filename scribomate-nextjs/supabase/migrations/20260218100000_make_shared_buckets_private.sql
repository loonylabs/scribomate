-- Migration: Make shared storage buckets private (authenticated-only)
--
-- Switches 6 public shared-asset buckets to private access.
-- Creates authenticated-only read policies for each bucket.
-- Upload is done via SERVICE_ROLE_KEY (bypasses RLS), so no upload policies needed.
--
-- Buckets affected:
--   Group 1 (UI display + server-side fetch):
--     - tts-voice-previews
--     - illustration-style-references
--     - thumbnail-style-references
--   Group 2 (URLs persisted in book_data JSONB):
--     - sound-effects
--     - background-music
--     - overlay-effects

-- ============================================
-- 1. Set all 6 buckets to private
-- ============================================

UPDATE storage.buckets SET public = false WHERE id = 'tts-voice-previews';
UPDATE storage.buckets SET public = false WHERE id = 'illustration-style-references';
UPDATE storage.buckets SET public = false WHERE id = 'thumbnail-style-references';
UPDATE storage.buckets SET public = false WHERE id = 'sound-effects';
UPDATE storage.buckets SET public = false WHERE id = 'background-music';
UPDATE storage.buckets SET public = false WHERE id = 'overlay-effects';

-- ============================================
-- 2. Drop old public-access policies
-- ============================================

DROP POLICY IF EXISTS "Anyone can read voice previews" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can read style references" ON storage.objects;
-- thumbnail-style-references had no explicit policy (relied on public=true)
DROP POLICY IF EXISTS "Public read access to sound effects" ON storage.objects;
DROP POLICY IF EXISTS "Public read access to background music" ON storage.objects;
DROP POLICY IF EXISTS "Public read access to overlay effects" ON storage.objects;

-- ============================================
-- 3. Create authenticated-only read policies
-- ============================================

CREATE POLICY "Authenticated users can read tts-voice-previews"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'tts-voice-previews');

CREATE POLICY "Authenticated users can read illustration-style-references"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'illustration-style-references');

CREATE POLICY "Authenticated users can read thumbnail-style-references"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'thumbnail-style-references');

CREATE POLICY "Authenticated users can read sound-effects"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'sound-effects');

CREATE POLICY "Authenticated users can read background-music"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'background-music');

CREATE POLICY "Authenticated users can read overlay-effects"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'overlay-effects');
