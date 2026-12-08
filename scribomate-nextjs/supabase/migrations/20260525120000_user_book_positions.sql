-- Migration: User listening position per book
-- Date: 2026-05-25
-- Feature: Consumer Experience — Audio Player (Story B)
--
-- Stores per-user resume position for the audio player at /listen/[bookId].
-- One row per (user_id, book_id). Section_id is SET NULL on section delete so
-- a stale position lands the player at track 0 instead of breaking. Position
-- is in whole seconds (sub-second precision not needed for audiobook resume).

CREATE TABLE IF NOT EXISTS public.cnt_user_book_positions (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES public.cnt_books(id) ON DELETE CASCADE,
    section_id UUID REFERENCES public.cnt_book_sections(id) ON DELETE SET NULL,
    position_seconds INTEGER NOT NULL DEFAULT 0
        CHECK (position_seconds >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (user_id, book_id)
);

ALTER TABLE public.cnt_user_book_positions OWNER TO postgres;

COMMENT ON TABLE public.cnt_user_book_positions IS
'Per-user audio player resume position. One row per (user, book). Updated by the /listen/[bookId] player via PUT /api/books/[bookId]/listening-position (throttled ~10s + flush on unmount).';

-- Lookup-by-book is rare (only "who's listening to this") — we don't need a
-- secondary index. The primary key already covers (user, book) lookups
-- which is the only hot path (mount-fetch + upsert).

-- RLS — strict user-scoped, no cross-user access
ALTER TABLE public.cnt_user_book_positions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cnt_user_book_positions_select ON public.cnt_user_book_positions;
CREATE POLICY cnt_user_book_positions_select ON public.cnt_user_book_positions
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS cnt_user_book_positions_insert ON public.cnt_user_book_positions;
CREATE POLICY cnt_user_book_positions_insert ON public.cnt_user_book_positions
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS cnt_user_book_positions_update ON public.cnt_user_book_positions;
CREATE POLICY cnt_user_book_positions_update ON public.cnt_user_book_positions
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS cnt_user_book_positions_delete ON public.cnt_user_book_positions;
CREATE POLICY cnt_user_book_positions_delete ON public.cnt_user_book_positions
    FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

-- service_role bypass (used by future Story D dashboard aggregations / cleanup)
DROP POLICY IF EXISTS cnt_user_book_positions_service_role ON public.cnt_user_book_positions;
CREATE POLICY cnt_user_book_positions_service_role ON public.cnt_user_book_positions
    TO service_role USING (true) WITH CHECK (true);

-- Grants
GRANT ALL ON TABLE public.cnt_user_book_positions TO anon;
GRANT ALL ON TABLE public.cnt_user_book_positions TO authenticated;
GRANT ALL ON TABLE public.cnt_user_book_positions TO service_role;

-- Updated-at trigger — reuses the standard helper from baseline migration
DROP TRIGGER IF EXISTS update_cnt_user_book_positions_updated_at ON public.cnt_user_book_positions;
CREATE TRIGGER update_cnt_user_book_positions_updated_at
    BEFORE UPDATE ON public.cnt_user_book_positions
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
