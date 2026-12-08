-- ========================================
-- Migration 012: Add section-audio export support
-- Purpose: Enable per-section audio export jobs
-- Created: 2026-01-05
-- ========================================

-- ========================================
-- 1. Add section_id column (nullable for book-level exports)
-- ========================================
ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS section_id UUID REFERENCES public.cnt_book_sections(id) ON DELETE CASCADE;

COMMENT ON COLUMN public.sys_export_jobs.section_id IS
  'Section being exported (NULL for book-level exports like PDF, set for section-level exports like audio)';

-- ========================================
-- 2. Add audio-related metadata columns
-- ========================================
ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS audio_duration_ms INTEGER;

COMMENT ON COLUMN public.sys_export_jobs.audio_duration_ms IS
  'Duration of generated audio in milliseconds (only for audio exports)';

ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS audio_format TEXT;

COMMENT ON COLUMN public.sys_export_jobs.audio_format IS
  'Audio format: mp3, wav, etc. (only for audio exports)';

ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS tts_model TEXT;

COMMENT ON COLUMN public.sys_export_jobs.tts_model IS
  'TTS model used for audio generation, e.g., edenai/openai-tts';

ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS tts_voice TEXT;

COMMENT ON COLUMN public.sys_export_jobs.tts_voice IS
  'Voice ID used for TTS, e.g., en-US-JennyNeural';

ALTER TABLE public.sys_export_jobs
ADD COLUMN IF NOT EXISTS character_count INTEGER;

COMMENT ON COLUMN public.sys_export_jobs.character_count IS
  'Number of characters processed (for billing/tracking)';

-- ========================================
-- 3. Update export_type CHECK constraint
-- ========================================

-- Drop existing constraint
ALTER TABLE public.sys_export_jobs
DROP CONSTRAINT IF EXISTS sys_export_jobs_export_type_check;

-- Add new constraint with section-audio
ALTER TABLE public.sys_export_jobs
ADD CONSTRAINT sys_export_jobs_export_type_check
CHECK (export_type IN ('pdf', 'epub', 'docx', 'section-audio'));

-- ========================================
-- 4. Update unique constraint for active jobs
-- ========================================

-- Drop old index
DROP INDEX IF EXISTS unique_active_job_per_book;

-- Create new index that includes section_id
-- For section-level exports: unique per (user, book, section, type)
-- For book-level exports: unique per (user, book, type) where section_id IS NULL
CREATE UNIQUE INDEX unique_active_export_job
  ON public.sys_export_jobs(user_id, book_id, COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid), export_type)
  WHERE status IN ('PENDING', 'PROCESSING');

-- ========================================
-- 5. Add index for section_id queries
-- ========================================
CREATE INDEX IF NOT EXISTS idx_sys_export_jobs_section_id
  ON public.sys_export_jobs(section_id)
  WHERE section_id IS NOT NULL;

-- Composite index for section audio history lookups
CREATE INDEX IF NOT EXISTS idx_sys_export_jobs_section_audio_history
  ON public.sys_export_jobs(book_id, section_id, export_type, completed_at DESC)
  WHERE export_type = 'section-audio' AND status = 'COMPLETED';

-- ========================================
-- 6. Update table comment
-- ========================================
COMMENT ON TABLE public.sys_export_jobs IS
  'Tracks asynchronous export jobs (PDF, EPUB, DOCX for books; audio for sections) with status updates and file URLs';

-- ========================================
-- Migration Complete
-- ========================================

-- Verification queries:
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'sys_export_jobs';
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'sys_export_jobs'::regclass;
