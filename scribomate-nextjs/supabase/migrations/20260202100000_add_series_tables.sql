-- Migration: Add series tables for book series feature
-- Date: 2026-02-02
-- Story: BS01 - Series Schema & CRUD Foundation
-- Description: Creates cnt_series and cnt_series_episodes tables,
--   adds series_id FK to cnt_books, adds world_data JSONB to cnt_worlds,
--   and migrates existing books with world_id into series.

-- ============================================================================
-- cnt_series - Book series within a world
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cnt_series (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    world_id UUID NOT NULL REFERENCES public.cnt_worlds(id) ON DELETE CASCADE,

    -- Metadata
    title TEXT NOT NULL DEFAULT '',
    description TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active')),

    -- Series-level entity data (genre, setting, audience, narrative, style, mainPlot)
    series_data JSONB NOT NULL DEFAULT '{}',

    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.cnt_series OWNER TO postgres;

COMMENT ON TABLE public.cnt_series IS
'Book series within a world. Stores series-level entities (genre, setting, audience, narrative, style) in series_data JSONB. Status draft=implicit placeholder, active=user activated series management.';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cnt_series_user_id ON public.cnt_series(user_id);
CREATE INDEX IF NOT EXISTS idx_cnt_series_world_id ON public.cnt_series(world_id);

-- RLS
ALTER TABLE public.cnt_series ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cnt_series_select ON public.cnt_series;
CREATE POLICY cnt_series_select ON public.cnt_series
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_series_insert ON public.cnt_series;
CREATE POLICY cnt_series_insert ON public.cnt_series
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_series_update ON public.cnt_series;
CREATE POLICY cnt_series_update ON public.cnt_series
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_series_delete ON public.cnt_series;
CREATE POLICY cnt_series_delete ON public.cnt_series
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_series_service_role ON public.cnt_series;
CREATE POLICY cnt_series_service_role ON public.cnt_series
    TO service_role USING (true) WITH CHECK (true);

-- Grants
GRANT ALL ON TABLE public.cnt_series TO anon;
GRANT ALL ON TABLE public.cnt_series TO authenticated;
GRANT ALL ON TABLE public.cnt_series TO service_role;


-- ============================================================================
-- cnt_series_episodes - Episode ideas/links within a series
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cnt_series_episodes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    series_id UUID NOT NULL REFERENCES public.cnt_series(id) ON DELETE CASCADE,
    book_id UUID REFERENCES public.cnt_books(id) ON DELETE SET NULL,
    whiteboard_session_id UUID REFERENCES public.sess_whiteboard(id) ON DELETE SET NULL,

    -- Episode metadata
    episode_number INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL DEFAULT '',
    description TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'in_progress', 'completed')),

    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.cnt_series_episodes OWNER TO postgres;

COMMENT ON TABLE public.cnt_series_episodes IS
'Episodes within a series. book_id is null for ideas not yet written. whiteboard_session_id links to brainstorming sessions.';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cnt_series_episodes_series_id ON public.cnt_series_episodes(series_id);
CREATE INDEX IF NOT EXISTS idx_cnt_series_episodes_book_id ON public.cnt_series_episodes(book_id)
    WHERE book_id IS NOT NULL;

-- RLS (ownership via series)
ALTER TABLE public.cnt_series_episodes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cnt_series_episodes_select ON public.cnt_series_episodes;
CREATE POLICY cnt_series_episodes_select ON public.cnt_series_episodes
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_series
            WHERE cnt_series.id = cnt_series_episodes.series_id
            AND cnt_series.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_series_episodes_insert ON public.cnt_series_episodes;
CREATE POLICY cnt_series_episodes_insert ON public.cnt_series_episodes
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cnt_series
            WHERE cnt_series.id = cnt_series_episodes.series_id
            AND cnt_series.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_series_episodes_update ON public.cnt_series_episodes;
CREATE POLICY cnt_series_episodes_update ON public.cnt_series_episodes
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_series
            WHERE cnt_series.id = cnt_series_episodes.series_id
            AND cnt_series.user_id = (SELECT auth.uid())
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cnt_series
            WHERE cnt_series.id = cnt_series_episodes.series_id
            AND cnt_series.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_series_episodes_delete ON public.cnt_series_episodes;
CREATE POLICY cnt_series_episodes_delete ON public.cnt_series_episodes
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_series
            WHERE cnt_series.id = cnt_series_episodes.series_id
            AND cnt_series.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_series_episodes_service_role ON public.cnt_series_episodes;
CREATE POLICY cnt_series_episodes_service_role ON public.cnt_series_episodes
    TO service_role USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.cnt_series_episodes TO anon;
GRANT ALL ON TABLE public.cnt_series_episodes TO authenticated;
GRANT ALL ON TABLE public.cnt_series_episodes TO service_role;


-- ============================================================================
-- ALTER existing tables
-- ============================================================================

-- Add series_id to books
ALTER TABLE public.cnt_books ADD COLUMN IF NOT EXISTS series_id UUID REFERENCES public.cnt_series(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_cnt_books_series_id ON public.cnt_books(series_id) WHERE series_id IS NOT NULL;

-- Add world_data JSONB to worlds (for future lore)
ALTER TABLE public.cnt_worlds ADD COLUMN IF NOT EXISTS world_data JSONB NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.cnt_worlds.world_data IS
'JSONB for future world-level data (lore, world settings, etc.). Not used yet.';


-- ============================================================================
-- DATA MIGRATION: Existing books → series + series_data
-- ============================================================================
-- For every book that has a world but no series yet:
-- 1. Create a cnt_series with series_data copied from book_data.book
-- 2. Link the book to the new series
-- 3. Create a cnt_series_episodes entry for the book
--
-- NOTE: book_data structure is { book: { genre, setting, audience, narrative, style, ... }, ui: {...}, _meta: {...} }
-- Only genre, setting, audience, narrative, style move to series_data.
-- plot, bookType, language remain in book_data (book-level).
-- _compression metadata on entities is preserved by copying the full JSONB sub-objects.
-- Story Spark / Whiteboard books have world_id=NULL and no genre/setting → not affected.

DO $$
DECLARE
  book_row RECORD;
  new_series_id UUID;
BEGIN
  FOR book_row IN
    SELECT b.id, b.user_id, b.world_id, b.title, b.book_data
    FROM public.cnt_books b
    WHERE b.world_id IS NOT NULL
      AND b.series_id IS NULL
  LOOP
    new_series_id := gen_random_uuid();

    INSERT INTO public.cnt_series (id, user_id, world_id, title, status, series_data, display_order)
    VALUES (
      new_series_id,
      book_row.user_id,
      book_row.world_id,
      COALESCE(book_row.title, 'Untitled Series'),
      'draft',
      jsonb_build_object(
        'genre',     book_row.book_data->'book'->'genre',
        'setting',   book_row.book_data->'book'->'setting',
        'audience',  book_row.book_data->'book'->'audience',
        'narrative', book_row.book_data->'book'->'narrative',
        'style',     book_row.book_data->'book'->'style'
      ),
      0
    );

    -- Link book to new series
    UPDATE public.cnt_books SET series_id = new_series_id WHERE id = book_row.id;

    -- Create episode entry for this book
    INSERT INTO public.cnt_series_episodes (series_id, book_id, episode_number, title, description, status, display_order)
    VALUES (
      new_series_id,
      book_row.id,
      1,
      COALESCE(book_row.title, 'Episode 1'),
      '',
      'in_progress',
      0
    );
  END LOOP;
END $$;
