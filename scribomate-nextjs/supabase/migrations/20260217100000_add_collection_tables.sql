-- Migration: Add collection tables for plot management grouping
-- Date: 2026-02-17
-- Description: Creates cnt_collections and cnt_collection_items tables
--   for lightweight book grouping (YouTube playlists, thematic bundles).
--   Parallel to the series system, but many-to-many and no world/entity requirements.

-- ============================================================================
-- cnt_collections - Lightweight book grouping
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cnt_collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,

    -- Metadata
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    collection_type TEXT NOT NULL DEFAULT 'thematic' CHECK (collection_type IN ('sequential', 'thematic')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.cnt_collections OWNER TO postgres;

COMMENT ON TABLE public.cnt_collections IS
'Lightweight book grouping for plot management. Unlike series (world-bound, 1:1 episodes), collections are many-to-many and require no world or shared entities. Types: sequential (ordered playlist) or thematic (unordered bundle).';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cnt_collections_user_id ON public.cnt_collections(user_id);

-- RLS
ALTER TABLE public.cnt_collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cnt_collections_select ON public.cnt_collections;
CREATE POLICY cnt_collections_select ON public.cnt_collections
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_collections_insert ON public.cnt_collections;
CREATE POLICY cnt_collections_insert ON public.cnt_collections
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_collections_update ON public.cnt_collections;
CREATE POLICY cnt_collections_update ON public.cnt_collections
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_collections_delete ON public.cnt_collections;
CREATE POLICY cnt_collections_delete ON public.cnt_collections
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_collections_service_role ON public.cnt_collections;
CREATE POLICY cnt_collections_service_role ON public.cnt_collections
    TO service_role USING (true) WITH CHECK (true);

-- Grants
GRANT ALL ON TABLE public.cnt_collections TO anon;
GRANT ALL ON TABLE public.cnt_collections TO authenticated;
GRANT ALL ON TABLE public.cnt_collections TO service_role;


-- ============================================================================
-- cnt_collection_items - Junction table (many-to-many books <-> collections)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cnt_collection_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_id UUID NOT NULL REFERENCES public.cnt_collections(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES public.cnt_books(id) ON DELETE CASCADE,

    position INTEGER NOT NULL DEFAULT 0,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(collection_id, book_id)
);

ALTER TABLE public.cnt_collection_items OWNER TO postgres;

COMMENT ON TABLE public.cnt_collection_items IS
'Junction table linking books to collections. A book can belong to multiple collections. Position is used for ordering in sequential collections.';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cnt_collection_items_collection_id ON public.cnt_collection_items(collection_id);
CREATE INDEX IF NOT EXISTS idx_cnt_collection_items_book_id ON public.cnt_collection_items(book_id);

-- RLS (ownership via collection)
ALTER TABLE public.cnt_collection_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cnt_collection_items_select ON public.cnt_collection_items;
CREATE POLICY cnt_collection_items_select ON public.cnt_collection_items
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_collections
            WHERE cnt_collections.id = cnt_collection_items.collection_id
            AND cnt_collections.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_collection_items_insert ON public.cnt_collection_items;
CREATE POLICY cnt_collection_items_insert ON public.cnt_collection_items
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cnt_collections
            WHERE cnt_collections.id = cnt_collection_items.collection_id
            AND cnt_collections.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_collection_items_update ON public.cnt_collection_items;
CREATE POLICY cnt_collection_items_update ON public.cnt_collection_items
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_collections
            WHERE cnt_collections.id = cnt_collection_items.collection_id
            AND cnt_collections.user_id = (SELECT auth.uid())
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cnt_collections
            WHERE cnt_collections.id = cnt_collection_items.collection_id
            AND cnt_collections.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_collection_items_delete ON public.cnt_collection_items;
CREATE POLICY cnt_collection_items_delete ON public.cnt_collection_items
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_collections
            WHERE cnt_collections.id = cnt_collection_items.collection_id
            AND cnt_collections.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_collection_items_service_role ON public.cnt_collection_items;
CREATE POLICY cnt_collection_items_service_role ON public.cnt_collection_items
    TO service_role USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.cnt_collection_items TO anon;
GRANT ALL ON TABLE public.cnt_collection_items TO authenticated;
GRANT ALL ON TABLE public.cnt_collection_items TO service_role;
