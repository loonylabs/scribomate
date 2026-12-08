-- ============================================================================
-- Migration: Add Storage Metadata Structure to sys_jobs_export
-- Version: 20260206120000
-- Date: 2026-02-06
-- Story: GDSA02 - Database Schema Migration
--
-- Purpose:
-- Extend sys_jobs_export.metadata JSONB to support storage provider metadata.
-- This enables hybrid storage (Supabase + Google Drive) without schema changes.
--
-- Metadata Structure (after migration):
-- {
--   storage: {
--     provider: 'supabase' | 'google_drive',
--     id: string,              -- bucket+path (Supabase) or fileId (GDrive)
--     mimeType: string,
--     uploadedAt: string,      -- ISO timestamp
--     _encryptedToken?: string,        -- Story 3: Token storage
--     _encryptedRefreshToken?: string
--   },
--   audio?: { duration_ms, format, tts_model, tts_voice, character_count },
--   image?: { width, height, format, prompt, model, style_tags },
--   pdf?: { page_count },
--   video?: { duration_ms, width, height, fps }
-- }
--
-- Backward Compatibility:
-- - Existing jobs without `storage` key continue to work
-- - file_url column remains as fallback for old jobs
-- ============================================================================

-- ============================================================================
-- STEP 1: Update metadata column comment (documentation only)
-- ============================================================================

COMMENT ON COLUMN "public"."sys_jobs_export"."metadata" IS
  'Type-specific metadata in JSONB format.

Storage metadata (Story GDSA02):
{
  storage: {
    provider: "supabase" | "google_drive",
    id: string,                -- Supabase: "bucket/path", GDrive: "fileId"
    mimeType: string,
    uploadedAt: ISO8601,
    _encryptedToken?: string,         -- GDrive only (AES-256-GCM)
    _encryptedRefreshToken?: string   -- GDrive only
  }
}

Type-specific metadata (existing):
- Audio: {audio: {duration_ms, format, tts_model, tts_voice, character_count}}
- Image: {image: {width, height, format, prompt, model, style_tags}}
- PDF: {pdf: {page_count}}
- Video: {video: {duration_ms, width, height, fps}}

Note: `storage` key is optional for backward compatibility.';

-- ============================================================================
-- STEP 2: Create helper function to extract storage provider
-- ============================================================================

CREATE OR REPLACE FUNCTION get_storage_provider(job_metadata JSONB)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT job_metadata->'storage'->>'provider';
$$;

COMMENT ON FUNCTION get_storage_provider(JSONB) IS
  'Extract storage provider from metadata.storage.provider. Returns NULL if not present.';

-- ============================================================================
-- STEP 3: Create helper function to extract storage ID
-- ============================================================================

CREATE OR REPLACE FUNCTION get_storage_id(job_metadata JSONB)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT job_metadata->'storage'->>'id';
$$;

COMMENT ON FUNCTION get_storage_id(JSONB) IS
  'Extract storage ID from metadata.storage.id. Returns bucket+path (Supabase) or fileId (GDrive).';

-- ============================================================================
-- STEP 4: Create helper function to check if GDrive storage
-- ============================================================================

CREATE OR REPLACE FUNCTION is_google_drive_storage(job_metadata JSONB)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT (job_metadata->'storage'->>'provider') = 'google_drive';
$$;

COMMENT ON FUNCTION is_google_drive_storage(JSONB) IS
  'Check if job uses Google Drive storage. Returns true if provider is google_drive.';

-- ============================================================================
-- Verification (uncomment to test locally)
-- ============================================================================

-- Insert test job with storage metadata:
-- INSERT INTO sys_jobs_export (user_id, book_id, export_type, status, metadata)
-- VALUES (
--   auth.uid(),
--   'test-book-id',
--   'pdf',
--   'COMPLETED',
--   '{"storage": {"provider": "google_drive", "id": "1A2b3C", "mimeType": "application/pdf", "uploadedAt": "2026-02-06T12:00:00Z"}}'::jsonb
-- );

-- Test helper functions:
-- SELECT
--   id,
--   get_storage_provider(metadata) AS provider,
--   get_storage_id(metadata) AS storage_id,
--   is_google_drive_storage(metadata) AS is_gdrive
-- FROM sys_jobs_export
-- WHERE export_type = 'pdf'
-- LIMIT 5;

-- ============================================================================
-- Migration Complete
-- ============================================================================
