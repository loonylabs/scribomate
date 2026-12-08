-- Add 'published' to book status lifecycle
-- Status flow: idea → in_progress → completed → published

-- Drop existing CHECK constraint and add new one with 'published'
ALTER TABLE public.cnt_books
  DROP CONSTRAINT IF EXISTS cnt_books_status_check;

ALTER TABLE public.cnt_books
  ADD CONSTRAINT cnt_books_status_check
  CHECK (status IN ('idea', 'in_progress', 'completed', 'published'));

COMMENT ON COLUMN public.cnt_books.status IS 'Lifecycle: idea (pre-writing), in_progress (active), completed (done), published (released)';
