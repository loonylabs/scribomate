-- Whiteboard activity should count as "book edit" for dashboard ordering.
--
-- The dashboard sorts books by cnt_books.last_modified_at DESC. Adding a
-- whiteboard message persists to sess_whiteboard only and never touches
-- cnt_books, so books with active whiteboard work did not bubble to the top.
--
-- Two-part change:
--   1) Extend `update_books_last_modified` to ALSO accept an explicit
--      last_modified_at write (lets other callers / triggers bump the
--      timestamp without changing one of the four content fields).
--   2) Add an AFTER INSERT/UPDATE trigger on sess_whiteboard that issues
--      such an explicit UPDATE on the linked cnt_books row whenever
--      session_data / generated_content changes.

-- 1) Allow explicit last_modified_at touches to pass through.
CREATE OR REPLACE FUNCTION public.update_books_last_modified()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF (
    OLD.title IS DISTINCT FROM NEW.title OR
    OLD.book_data IS DISTINCT FROM NEW.book_data OR
    OLD.ui_state IS DISTINCT FROM NEW.ui_state OR
    OLD.world_id IS DISTINCT FROM NEW.world_id
  ) THEN
    NEW.last_modified_at = NOW();
  ELSIF NEW.last_modified_at IS DISTINCT FROM OLD.last_modified_at THEN
    -- Explicit timestamp touch (e.g. from whiteboard activity trigger).
    -- Keep the caller-provided value as-is.
    NULL;
  ELSE
    NEW.last_modified_at = OLD.last_modified_at;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.update_books_last_modified() IS
  'Content-aware trigger function for cnt_books.last_modified_at. Updates the timestamp when actual content changes (title, book_data, ui_state, world_id) OR when an explicit last_modified_at touch is provided (e.g. from sess_whiteboard activity). Administrative changes (is_active, version, device_id) preserve the existing timestamp.';

-- 2) Whiteboard activity → touch linked book.
CREATE OR REPLACE FUNCTION public.touch_book_from_whiteboard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  target_book_id uuid;
  content_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    target_book_id := NEW.book_id;
    content_changed := NEW.session_data IS NOT NULL OR NEW.generated_content IS NOT NULL;
  ELSE
    target_book_id := COALESCE(NEW.book_id, OLD.book_id);
    content_changed := (
      OLD.session_data IS DISTINCT FROM NEW.session_data
      OR OLD.generated_content IS DISTINCT FROM NEW.generated_content
    );
  END IF;

  IF target_book_id IS NOT NULL AND content_changed THEN
    UPDATE public.cnt_books
       SET last_modified_at = NOW()
     WHERE id = target_book_id;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.touch_book_from_whiteboard() IS
  'Bubbles cnt_books.last_modified_at on whiteboard session_data/generated_content changes so books with recent whiteboard work appear at the top of the dashboard.';

DROP TRIGGER IF EXISTS touch_book_from_whiteboard_trigger ON public.sess_whiteboard;

CREATE TRIGGER touch_book_from_whiteboard_trigger
AFTER INSERT OR UPDATE ON public.sess_whiteboard
FOR EACH ROW
EXECUTE FUNCTION public.touch_book_from_whiteboard();
