-- Migration: Adventure Mode foundation
-- Date: 2026-05-12
-- Feature: Adventure Mode (playable adventures from finished books)
-- Spec: ADVENTURE_MODE.md (internal wiki, not published)
--
-- Creates two tables:
--   cnt_adventures         — Adventure skeleton per (book, hook)
--   cnt_adventure_sessions — Game session per (user, adventure)
--
-- RLS: both tables are STRICT user-scoped — never public, even if the
-- parent book is public. Adventures and sessions belong only to the
-- book's creator.

-- ============================================================================
-- cnt_adventures — Adventure skeleton (one row per chosen hook per book)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cnt_adventures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    book_id UUID NOT NULL REFERENCES public.cnt_books(id) ON DELETE CASCADE,

    -- Stable string id matching book_data.adventures.hooks[].id
    -- Allows EXTRACT to be re-run and BUILD to map back to the right hook.
    hook_id TEXT NOT NULL,

    -- Translations: Record<locale, string>
    title JSONB NOT NULL DEFAULT '{}'::jsonb,
    pitch JSONB NOT NULL DEFAULT '{}'::jsonb,

    -- Length preference selected at build time
    length_bias TEXT CHECK (length_bias IN ('short', 'standard', 'long')),

    -- Full canonical AdventureSkeleton (Beats + World + Actions)
    -- Populated by BUILD pipeline. Null while pending/building.
    skeleton JSONB,

    -- Validated difficulty 1-5 (output of VALIDATE phase)
    difficulty INT CHECK (difficulty BETWEEN 1 AND 5),

    -- Build lifecycle
    build_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (build_status IN ('pending', 'building', 'ready', 'failed')),
    build_job_id UUID NULL,                 -- → sys_jobs_pipeline(id), nullable
    build_error TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- One adventure per (book, hook) — a hook is either built or not built,
    -- you can't have multiple builds of the same hook side-by-side.
    UNIQUE (book_id, hook_id)
);

ALTER TABLE public.cnt_adventures OWNER TO postgres;

COMMENT ON TABLE public.cnt_adventures IS
'Adventure skeleton per (book, hook). Built by AdventureBuildPipeline (3-pass + validate). RLS: strict user-scoped via cnt_books.user_id — never public.';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cnt_adventures_book_id
    ON public.cnt_adventures(book_id);

CREATE INDEX IF NOT EXISTS idx_cnt_adventures_building
    ON public.cnt_adventures(build_status)
    WHERE build_status = 'building';

CREATE INDEX IF NOT EXISTS idx_cnt_adventures_build_job
    ON public.cnt_adventures(build_job_id)
    WHERE build_job_id IS NOT NULL;

-- RLS — strict user-scoped via book subquery, NO public access
ALTER TABLE public.cnt_adventures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cnt_adventures_select ON public.cnt_adventures;
CREATE POLICY cnt_adventures_select ON public.cnt_adventures
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_books
            WHERE cnt_books.id = cnt_adventures.book_id
              AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_adventures_insert ON public.cnt_adventures;
CREATE POLICY cnt_adventures_insert ON public.cnt_adventures
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cnt_books
            WHERE cnt_books.id = cnt_adventures.book_id
              AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_adventures_update ON public.cnt_adventures;
CREATE POLICY cnt_adventures_update ON public.cnt_adventures
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_books
            WHERE cnt_books.id = cnt_adventures.book_id
              AND cnt_books.user_id = (SELECT auth.uid())
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cnt_books
            WHERE cnt_books.id = cnt_adventures.book_id
              AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_adventures_delete ON public.cnt_adventures;
CREATE POLICY cnt_adventures_delete ON public.cnt_adventures
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cnt_books
            WHERE cnt_books.id = cnt_adventures.book_id
              AND cnt_books.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS cnt_adventures_service_role ON public.cnt_adventures;
CREATE POLICY cnt_adventures_service_role ON public.cnt_adventures
    TO service_role USING (true) WITH CHECK (true);

-- Grants
GRANT ALL ON TABLE public.cnt_adventures TO anon;
GRANT ALL ON TABLE public.cnt_adventures TO authenticated;
GRANT ALL ON TABLE public.cnt_adventures TO service_role;

-- Updated-at trigger
DROP TRIGGER IF EXISTS update_cnt_adventures_timestamp ON public.cnt_adventures;
CREATE TRIGGER update_cnt_adventures_timestamp
    BEFORE UPDATE ON public.cnt_adventures
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


-- ============================================================================
-- cnt_adventure_sessions — Game state per (user, adventure)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cnt_adventure_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    adventure_id UUID NOT NULL REFERENCES public.cnt_adventures(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

    -- AdventureSessionState (canonical state — currentBeatId, currentLocationId,
    -- inventory, knowledgeGained, beatProgress, lookCache, turnLog, ttsEnabled,
    -- restartCount, …). Fully defined in src/shared/types/adventure.types.ts.
    state JSONB NOT NULL DEFAULT '{}'::jsonb,

    -- Lifecycle
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'won', 'abandoned')),
    restart_count INT NOT NULL DEFAULT 0,

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    -- One session per (user, adventure). Restart wipes state in-place
    -- and increments restart_count.
    UNIQUE (adventure_id, user_id)
);

ALTER TABLE public.cnt_adventure_sessions OWNER TO postgres;

COMMENT ON TABLE public.cnt_adventure_sessions IS
'Game session state per (user, adventure). One session per pair; restart wipes state and increments restart_count. RLS: strict user_id = auth.uid().';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cnt_adventure_sessions_user_id
    ON public.cnt_adventure_sessions(user_id);

CREATE INDEX IF NOT EXISTS idx_cnt_adventure_sessions_adventure_id
    ON public.cnt_adventure_sessions(adventure_id);

CREATE INDEX IF NOT EXISTS idx_cnt_adventure_sessions_active
    ON public.cnt_adventure_sessions(user_id, last_played_at DESC)
    WHERE status = 'active';

-- RLS — strict per-user, no public access
ALTER TABLE public.cnt_adventure_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cnt_adventure_sessions_select ON public.cnt_adventure_sessions;
CREATE POLICY cnt_adventure_sessions_select ON public.cnt_adventure_sessions
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_adventure_sessions_insert ON public.cnt_adventure_sessions;
CREATE POLICY cnt_adventure_sessions_insert ON public.cnt_adventure_sessions
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_adventure_sessions_update ON public.cnt_adventure_sessions;
CREATE POLICY cnt_adventure_sessions_update ON public.cnt_adventure_sessions
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_adventure_sessions_delete ON public.cnt_adventure_sessions;
CREATE POLICY cnt_adventure_sessions_delete ON public.cnt_adventure_sessions
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS cnt_adventure_sessions_service_role ON public.cnt_adventure_sessions;
CREATE POLICY cnt_adventure_sessions_service_role ON public.cnt_adventure_sessions
    TO service_role USING (true) WITH CHECK (true);

-- Grants
GRANT ALL ON TABLE public.cnt_adventure_sessions TO anon;
GRANT ALL ON TABLE public.cnt_adventure_sessions TO authenticated;
GRANT ALL ON TABLE public.cnt_adventure_sessions TO service_role;

-- Updated-at trigger — last_played_at acts as the updated_at marker
-- (state changes on every turn). We don't use update_updated_at_column()
-- because we want last_played_at touched only on state writes, not metadata.
DROP TRIGGER IF EXISTS update_cnt_adventure_sessions_last_played ON public.cnt_adventure_sessions;
CREATE OR REPLACE FUNCTION public.update_adventure_session_last_played()
RETURNS TRIGGER AS $$
BEGIN
    NEW.last_played_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_cnt_adventure_sessions_last_played
    BEFORE UPDATE OF state ON public.cnt_adventure_sessions
    FOR EACH ROW EXECUTE FUNCTION public.update_adventure_session_last_played();
