-- ========================================
-- Migration 024: Public Books System
-- Purpose: Allow admins to mark books as public for marketing landing page
-- Story: docs/stories/lp02_public-demo-books-admin.md
-- Created: 2026-01-09
-- ========================================

-- ========================================
-- 1. Add is_public column to cnt_books
-- ========================================
ALTER TABLE public.cnt_books
ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.cnt_books.is_public IS
  'When true, this book is visible on the marketing landing page (only admin/moderator can set)';

-- ========================================
-- 2. Index for efficient public book queries
-- ========================================
-- Partial index on is_public = true for fast public book lookups
CREATE INDEX IF NOT EXISTS idx_cnt_books_is_public
  ON public.cnt_books(is_public)
  WHERE is_public = true;

-- ========================================
-- 3. RLS Policy: Public books readable by everyone
-- ========================================
-- This policy allows anonymous and authenticated users to read public books
-- The existing "cnt_books_select" policy uses USING (auth.uid() = user_id)
-- New policy is ADDITIVE (Postgres RLS uses OR logic between policies)

CREATE POLICY "cnt_books_select_public"
  ON public.cnt_books
  FOR SELECT
  TO anon, authenticated
  USING (is_public = true);

-- ========================================
-- 4. RLS Policy: Public book sections readable by everyone
-- ========================================
-- Allow reading sections of public books
CREATE POLICY "cnt_book_sections_select_public"
  ON public.cnt_book_sections
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cnt_books
      WHERE id = cnt_book_sections.book_id
      AND is_public = true
    )
  );

-- ========================================
-- 5. RLS Policy: Public book entities readable by everyone
-- ========================================
-- Allow reading book-entity links for public books
CREATE POLICY "cnt_book_entities_select_public"
  ON public.cnt_book_entities
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cnt_books
      WHERE id = cnt_book_entities.book_id
      AND is_public = true
    )
  );

-- ========================================
-- 6. RLS Policy: Export jobs for public books readable by everyone
-- ========================================
-- Allow reading completed audio exports for public books (for audio playback)
CREATE POLICY "sys_export_jobs_select_public_audio"
  ON public.sys_export_jobs
  FOR SELECT
  TO anon, authenticated
  USING (
    status = 'COMPLETED'
    AND export_type = 'section-audio'
    AND EXISTS (
      SELECT 1 FROM public.cnt_books
      WHERE id = sys_export_jobs.book_id
      AND is_public = true
    )
  );

-- ========================================
-- 7. Grant anon access to required tables
-- ========================================
-- Anon needs SELECT access to read public books
GRANT SELECT ON public.cnt_books TO anon;
GRANT SELECT ON public.cnt_book_sections TO anon;
GRANT SELECT ON public.cnt_book_entities TO anon;
GRANT SELECT ON public.sys_export_jobs TO anon;

-- ========================================
-- Migration Complete
-- ========================================

-- Verification queries:
/*
-- Check column exists
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'cnt_books' AND column_name = 'is_public';

-- Check index exists
SELECT indexname FROM pg_indexes
WHERE tablename = 'cnt_books' AND indexname = 'idx_cnt_books_is_public';

-- Check policies exist
SELECT policyname FROM pg_policies
WHERE tablename IN ('cnt_books', 'cnt_book_sections', 'sys_export_jobs')
AND policyname LIKE '%public%';

-- Test public book access (as anon)
-- SET ROLE anon;
-- SELECT id, title FROM cnt_books WHERE is_public = true LIMIT 5;
-- RESET ROLE;
*/
