-- ========================================
-- Migration 010: Create sys_export_jobs table
-- Purpose: Asynchronous PDF export job tracking with RLS
-- Created: 2026-01-01
-- ========================================

-- ========================================
-- 1. Create sys_export_jobs table
-- ========================================
CREATE TABLE IF NOT EXISTS public.sys_export_jobs (
  -- Primary Keys & References
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES public.cnt_books(id) ON DELETE CASCADE,

  -- Export Configuration
  export_type TEXT NOT NULL DEFAULT 'pdf' CHECK (export_type IN ('pdf', 'epub', 'docx')),

  -- Status Tracking
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'ERROR')
  ),

  -- Output Data
  file_url TEXT,  -- Signed URL to PDF (NULL until COMPLETED)
  file_size_bytes BIGINT,  -- Size of generated file

  -- Processing Metadata
  error_message TEXT,  -- Reason if status = ERROR
  processing_duration_ms INTEGER,  -- How long generation took

  -- Retention Policy
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),

  -- Audit Trail
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMP WITH TIME ZONE,  -- When status changed to COMPLETED/ERROR
  started_at TIMESTAMP WITH TIME ZONE  -- When status changed to PROCESSING
);

-- ========================================
-- 2. Create indexes for performance
-- ========================================

-- Unique Index: Only 1 active job per user+book+type combination
-- (partial unique index with WHERE clause)
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_job_per_book
  ON public.sys_export_jobs(user_id, book_id, export_type)
  WHERE status IN ('PENDING', 'PROCESSING');

-- Index for querying user's jobs
CREATE INDEX IF NOT EXISTS idx_sys_export_jobs_user_id
  ON public.sys_export_jobs(user_id);

-- Index for querying book's jobs
CREATE INDEX IF NOT EXISTS idx_sys_export_jobs_book_id
  ON public.sys_export_jobs(book_id);

-- Index for querying active jobs (PENDING/PROCESSING)
CREATE INDEX IF NOT EXISTS idx_sys_export_jobs_status
  ON public.sys_export_jobs(status)
  WHERE status IN ('PENDING', 'PROCESSING');

-- Index for sorting by creation time (most recent first)
CREATE INDEX IF NOT EXISTS idx_sys_export_jobs_created_at
  ON public.sys_export_jobs(created_at DESC);

-- Index for cleanup job (expired exports)
CREATE INDEX IF NOT EXISTS idx_sys_export_jobs_expires_at
  ON public.sys_export_jobs(expires_at)
  WHERE status IN ('COMPLETED', 'ERROR');

-- ========================================
-- 3. Enable Row Level Security (RLS)
-- ========================================
ALTER TABLE public.sys_export_jobs ENABLE ROW LEVEL SECURITY;

-- ========================================
-- 4. Create RLS Policies
-- ========================================

-- Policy 1: SELECT - Users can only see their own export jobs
CREATE POLICY "sys_export_jobs_select_own"
  ON public.sys_export_jobs
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Policy 2: INSERT - Users can only create jobs for themselves
CREATE POLICY "sys_export_jobs_insert_own"
  ON public.sys_export_jobs
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Policy 3: UPDATE - Only backend service role can update
-- Note: Backend uses service role key which bypasses RLS
-- This policy prevents users from updating jobs directly
CREATE POLICY "sys_export_jobs_update_system_only"
  ON public.sys_export_jobs
  FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

-- Policy 4: DELETE - Only cleanup job can delete (not users)
CREATE POLICY "sys_export_jobs_delete_system_only"
  ON public.sys_export_jobs
  FOR DELETE
  TO authenticated
  USING (false);

-- ========================================
-- 5. Create cleanup function for expired exports
-- ========================================

CREATE OR REPLACE FUNCTION cleanup_expired_exports()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Delete expired export jobs (older than expires_at)
  DELETE FROM public.sys_export_jobs
  WHERE expires_at < NOW()
  AND status IN ('COMPLETED', 'ERROR');

  -- Log cleanup action
  RAISE NOTICE 'Cleaned up expired export jobs at %', NOW();

  -- TODO: Delete associated files from Supabase Storage
  -- This requires additional implementation:
  -- 1. Extract file paths from file_url
  -- 2. Call Supabase Storage API to delete files
  -- 3. Handle errors if files already deleted

END;
$$;

-- Add comment to function
COMMENT ON FUNCTION cleanup_expired_exports() IS
  'Daily cleanup job for expired sys_export_jobs records. Run via pg_cron or external scheduler.';

-- ========================================
-- 6. Add table and column comments
-- ========================================

COMMENT ON TABLE public.sys_export_jobs IS
  'Tracks asynchronous export jobs (PDF, EPUB, DOCX) with status updates and file URLs';

COMMENT ON COLUMN public.sys_export_jobs.id IS
  'Unique job identifier';

COMMENT ON COLUMN public.sys_export_jobs.user_id IS
  'User who initiated the export';

COMMENT ON COLUMN public.sys_export_jobs.book_id IS
  'Book being exported';

COMMENT ON COLUMN public.sys_export_jobs.export_type IS
  'Export format: pdf, epub, or docx';

COMMENT ON COLUMN public.sys_export_jobs.status IS
  'Job status: PENDING → PROCESSING → COMPLETED | ERROR';

COMMENT ON COLUMN public.sys_export_jobs.file_url IS
  'Signed URL to download the exported file (24-hour expiry)';

COMMENT ON COLUMN public.sys_export_jobs.file_size_bytes IS
  'Size of the generated file in bytes';

COMMENT ON COLUMN public.sys_export_jobs.error_message IS
  'Error details if status is ERROR';

COMMENT ON COLUMN public.sys_export_jobs.processing_duration_ms IS
  'How long the export took to complete (in milliseconds)';

COMMENT ON COLUMN public.sys_export_jobs.expires_at IS
  'When this job record should be deleted (default: 30 days after creation)';

COMMENT ON COLUMN public.sys_export_jobs.created_at IS
  'When the job was created';

COMMENT ON COLUMN public.sys_export_jobs.completed_at IS
  'When the job finished (COMPLETED or ERROR)';

COMMENT ON COLUMN public.sys_export_jobs.started_at IS
  'When the job started processing';

-- ========================================
-- Migration Complete
-- ========================================

-- To run this migration manually:
-- 1. Connect to your Supabase database
-- 2. Run: psql -h <host> -U postgres -d postgres -f 010_create_sys_export_jobs_table.sql
-- 3. Verify with: SELECT * FROM public.sys_export_jobs LIMIT 1;

-- To setup pg_cron for automatic cleanup (optional):
-- SELECT cron.schedule('cleanup-exports', '0 2 * * *', 'SELECT cleanup_expired_exports();');
