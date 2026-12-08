-- Migration: Add content_updated_at column to cnt_book_sections
-- Purpose: Track when exportable content (rewrite/selected_draft) changes,
--          separate from general updated_at which changes on ANY update.
-- This fixes false "outdated" detection for PDF/Audio exports.

-- 1. Add the new column
ALTER TABLE public.cnt_book_sections
ADD COLUMN IF NOT EXISTS content_updated_at TIMESTAMPTZ;

-- 2. Backfill: Set content_updated_at to updated_at for existing rows
-- This ensures existing sections with content are not marked as "never updated"
UPDATE public.cnt_book_sections
SET content_updated_at = updated_at
WHERE content_updated_at IS NULL
  AND (rewrite IS NOT NULL OR selected_draft IS NOT NULL);

-- 3. Add index for efficient querying in export history routes
CREATE INDEX IF NOT EXISTS idx_cnt_book_sections_content_updated_at
ON public.cnt_book_sections(book_id, content_updated_at);

-- 4. Add comment for documentation
COMMENT ON COLUMN public.cnt_book_sections.content_updated_at IS
'Timestamp of last content change (rewrite or selected_draft). Used for export outdated detection. Unlike updated_at, this only changes when exportable text content changes.';
