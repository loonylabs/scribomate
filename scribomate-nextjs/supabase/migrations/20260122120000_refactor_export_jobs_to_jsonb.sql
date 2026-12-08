-- ========================================
-- Migration: Refactor sys_jobs_export to use JSONB metadata
-- Purpose: Replace type-specific columns with flexible JSONB structure
-- Date: 2026-01-22
-- ========================================

-- This migration:
-- 1. Adds metadata JSONB column
-- 2. Migrates existing audio-specific data to metadata.audio
-- 3. Drops type-specific columns
-- 4. Adds image export types to export_type constraint

-- ========================================
-- STEP 1: Add metadata JSONB column
-- ========================================

ALTER TABLE "public"."sys_jobs_export"
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

COMMENT ON COLUMN "public"."sys_jobs_export"."metadata" IS
  'Type-specific metadata in JSONB format. Audio: {audio: {duration_ms, format, tts_model, tts_voice, character_count}}. Image: {image: {width, height, format, prompt, model, style_tags}}. PDF: {pdf: {page_count}}';

-- ========================================
-- STEP 2: Migrate existing audio data to metadata
-- ========================================

-- Migrate audio-specific columns to metadata.audio
UPDATE "public"."sys_jobs_export"
SET metadata = jsonb_build_object(
  'audio', jsonb_build_object(
    'duration_ms', audio_duration_ms,
    'format', audio_format,
    'tts_model', tts_model,
    'tts_voice', tts_voice,
    'character_count', character_count
  )
)
WHERE export_type IN ('section-audio', 'book-audio')
  AND (
    audio_duration_ms IS NOT NULL
    OR audio_format IS NOT NULL
    OR tts_model IS NOT NULL
    OR tts_voice IS NOT NULL
    OR character_count IS NOT NULL
  );

-- ========================================
-- STEP 3: Drop old type-specific columns
-- ========================================

ALTER TABLE "public"."sys_jobs_export"
  DROP COLUMN IF EXISTS audio_duration_ms,
  DROP COLUMN IF EXISTS audio_format,
  DROP COLUMN IF EXISTS tts_model,
  DROP COLUMN IF EXISTS tts_voice,
  DROP COLUMN IF EXISTS character_count;

-- ========================================
-- STEP 4: Add image export types
-- ========================================

-- Drop existing constraint
ALTER TABLE "public"."sys_jobs_export"
  DROP CONSTRAINT IF EXISTS "sys_jobs_export_export_type_check";

-- Add updated constraint with image types
ALTER TABLE "public"."sys_jobs_export"
  ADD CONSTRAINT "sys_jobs_export_export_type_check"
  CHECK (("export_type" = ANY (ARRAY[
    'pdf'::"text",
    'epub'::"text",
    'docx'::"text",
    'section-audio'::"text",
    'book-audio'::"text",
    'section-image'::"text",
    'protagonist-image'::"text"
  ])));

-- ========================================
-- STEP 5: Create helper functions for metadata access
-- ========================================

-- Function: Get audio duration from metadata
CREATE OR REPLACE FUNCTION get_audio_duration_ms(job_metadata JSONB)
RETURNS INTEGER
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT (job_metadata->'audio'->>'duration_ms')::INTEGER;
$$;

COMMENT ON FUNCTION get_audio_duration_ms(JSONB) IS
  'Extract audio duration from metadata JSONB. Returns NULL if not present.';

-- Function: Get TTS voice from metadata
CREATE OR REPLACE FUNCTION get_tts_voice(job_metadata JSONB)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT job_metadata->'audio'->>'tts_voice';
$$;

COMMENT ON FUNCTION get_tts_voice(JSONB) IS
  'Extract TTS voice from metadata JSONB. Returns NULL if not present.';

-- Function: Get image dimensions from metadata
CREATE OR REPLACE FUNCTION get_image_dimensions(job_metadata JSONB)
RETURNS TABLE(width INTEGER, height INTEGER)
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT
    (job_metadata->'image'->>'width')::INTEGER,
    (job_metadata->'image'->>'height')::INTEGER;
$$;

COMMENT ON FUNCTION get_image_dimensions(JSONB) IS
  'Extract image width and height from metadata JSONB. Returns NULL if not present.';

-- ========================================
-- Migration Complete
-- ========================================

-- Verification queries:
-- SELECT id, export_type, metadata FROM sys_jobs_export WHERE export_type LIKE '%audio%' LIMIT 5;
-- SELECT id, export_type, metadata FROM sys_jobs_export WHERE export_type LIKE '%image%' LIMIT 5;
