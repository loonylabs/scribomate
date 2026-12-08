-- ============================================================================
-- Migration: Change sess_story_spark.book_id FK to CASCADE DELETE
-- Description: When a book is deleted, automatically delete associated Story Spark
--              sessions instead of setting book_id to NULL (orphaned records)
-- Date: 2026-01-19
-- Branch: fix/storage-cleanup-orphaned-files
-- ============================================================================
--
-- CONTEXT:
-- Story Spark sessions contain generation parameters (tags, persona_name, etc.)
-- that are only meaningful in context of the created book. When the book is
-- deleted, the session should be deleted too (similar to sess_whiteboard).
--
-- BEFORE: book_id ON DELETE SET NULL (session remains with book_id = NULL)
-- AFTER:  book_id ON DELETE CASCADE (session deleted with book)
--
-- NOTE: This also helps data minimisation - persona_name (child names)
-- are deleted when the book is deleted, not left orphaned.
-- ============================================================================

-- Step 1: Drop the existing FK constraint
ALTER TABLE public.sess_story_spark
  DROP CONSTRAINT IF EXISTS sess_story_spark_book_id_fkey;

-- Step 2: Add new FK constraint with CASCADE DELETE
ALTER TABLE public.sess_story_spark
  ADD CONSTRAINT sess_story_spark_book_id_fkey
  FOREIGN KEY (book_id)
  REFERENCES public.cnt_books(id)
  ON DELETE CASCADE;

-- Step 3: Clean up any orphaned sessions (book_id = NULL)
-- These are sessions where the book was already deleted before this migration
DELETE FROM public.sess_story_spark
WHERE book_id IS NULL;

-- ============================================================================
-- VERIFICATION: After applying this migration, verify with:
--   SELECT conname, confdeltype FROM pg_constraint
--   WHERE conname = 'sess_story_spark_book_id_fkey';
-- Expected: confdeltype = 'c' (CASCADE)
-- ============================================================================
