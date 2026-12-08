-- Add lifecycle status and sort_order columns to cnt_books
-- Status: 'idea' (pre-writing), 'in_progress' (active), 'completed' (archived)
-- Default 'in_progress' for backwards compatibility with existing books

-- Add status column
ALTER TABLE public.cnt_books
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'in_progress'
  CHECK (status IN ('idea', 'in_progress', 'completed'));

-- Add sort_order for drag-and-drop priority
ALTER TABLE public.cnt_books
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

-- Composite index for efficient filtered queries
CREATE INDEX IF NOT EXISTS idx_cnt_books_user_status_sort
  ON public.cnt_books(user_id, status, sort_order);

COMMENT ON COLUMN public.cnt_books.status IS 'Lifecycle: idea (pre-writing), in_progress (active), completed (archived)';
COMMENT ON COLUMN public.cnt_books.sort_order IS 'User priority order for drag-and-drop (lower = higher priority)';
