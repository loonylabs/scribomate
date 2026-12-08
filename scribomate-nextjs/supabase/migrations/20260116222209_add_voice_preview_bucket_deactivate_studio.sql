-- ============================================================================
-- Migration: Add Voice Preview Public Bucket & Deactivate Google Studio
-- Version: 20260116222209
-- Date: 2026-01-16
--
-- Purpose:
-- 1. Create public bucket 'tts-voice-previews' for voice preview audio files
-- 2. Deactivate Google TTS Studio model (too expensive for regular users)
--
-- Preview Bucket Details:
-- - Public read access (no signed URLs needed)
-- - Files served via: {SUPABASE_URL}/storage/v1/object/public/tts-voice-previews/{voiceId}.mp3
-- - Contains pre-generated 2-sentence demo audio for each voice
-- - Approximately 30 voices x ~100KB = ~3MB total storage
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create public bucket for voice previews
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tts-voice-previews',
  'tts-voice-previews',
  true,  -- PUBLIC bucket - no auth required for read
  524288,  -- 512 KB max (previews are small, ~50-100KB each)
  ARRAY['audio/mpeg', 'audio/mp3']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- STEP 2: Add RLS policy for public read access
-- Public buckets still need a SELECT policy for anonymous access
-- -----------------------------------------------------------------------------

-- Allow anyone to read voice previews (public bucket)
DROP POLICY IF EXISTS "Anyone can read voice previews" ON storage.objects;
CREATE POLICY "Anyone can read voice previews"
ON storage.objects FOR SELECT
USING (bucket_id = 'tts-voice-previews');

-- Only service role can insert/update/delete (admin uploads via migration/script)
-- No INSERT/UPDATE/DELETE policies = only service role can modify

-- -----------------------------------------------------------------------------
-- STEP 3: Deactivate Google TTS Studio model
-- Reason: $160/million chars is 10x more expensive than Chirp3/Neural2
-- Users cannot effectively use it without understanding the cost implications
-- -----------------------------------------------------------------------------

UPDATE cfg_models
SET
  active = false,
  description = 'Google Cloud TTS Studio - Premium quality for audiobooks. [DEACTIVATED: Premium pricing ($160/million chars) - contact support to enable]',
  updated_at = NOW()
WHERE model_name = 'google/tts-studio'
AND active = true;

-- -----------------------------------------------------------------------------
-- Verification (uncomment to test)
-- -----------------------------------------------------------------------------

-- Check bucket was created
-- SELECT id, name, public, file_size_limit FROM storage.buckets WHERE id = 'tts-voice-previews';

-- Check Studio is deactivated
-- SELECT model_name, active, description FROM cfg_models WHERE model_name = 'google/tts-studio';

-- Check active TTS models
-- SELECT model_name, active FROM cfg_models WHERE model_type = 'tts' ORDER BY active DESC, quality_score DESC;
