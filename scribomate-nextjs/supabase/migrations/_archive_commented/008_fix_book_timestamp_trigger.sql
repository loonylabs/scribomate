-- Migration 008: Fix book last_modified_at trigger
--
-- Issue: The trigger updates last_modified_at on ANY update to cnt_books,
-- including administrative changes like is_active. When switching books,
-- ALL books get their is_active updated (deactivated), causing all books
-- to show the same last_modified_at timestamp.
--
-- Solution: Only update last_modified_at when actual content changes
-- (title, book_data, ui_state), not administrative flags (is_active, version).

-- ============================================================================
-- Update the trigger function to be content-aware
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_books_last_modified()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update last_modified_at if actual content changed
  -- Skip update for administrative changes (is_active, version, device_id)
  IF (
    OLD.title IS DISTINCT FROM NEW.title OR
    OLD.book_data IS DISTINCT FROM NEW.book_data OR
    OLD.ui_state IS DISTINCT FROM NEW.ui_state OR
    OLD.world_id IS DISTINCT FROM NEW.world_id
  ) THEN
    NEW.last_modified_at = NOW();
  ELSE
    -- Preserve the old timestamp for admin-only changes
    NEW.last_modified_at = OLD.last_modified_at;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Verify the trigger is still attached (it should be from baseline migration)
-- ============================================================================

-- Drop and recreate to ensure it uses the updated function
DROP TRIGGER IF EXISTS update_cnt_books_timestamp ON public.cnt_books;
CREATE TRIGGER update_cnt_books_timestamp
  BEFORE UPDATE ON public.cnt_books
  FOR EACH ROW
  EXECUTE FUNCTION public.update_books_last_modified();

-- ============================================================================
-- Add comment documenting the behavior
-- ============================================================================

COMMENT ON FUNCTION public.update_books_last_modified() IS
'Content-aware trigger function for cnt_books.last_modified_at.
Only updates the timestamp when actual content changes (title, book_data, ui_state, world_id).
Administrative changes (is_active, version, device_id) preserve the existing timestamp.
This prevents all books from getting the same timestamp when switching active books.';
