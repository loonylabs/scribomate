-- Add user-defined tags for book categorization
-- Tags enable flexible grouping beyond status-based filtering on the Plot Management page

ALTER TABLE public.cnt_books ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_cnt_books_tags ON public.cnt_books USING GIN (tags);

COMMENT ON COLUMN public.cnt_books.tags IS 'User-defined tags for book categorization (lowercase, max 10)';
