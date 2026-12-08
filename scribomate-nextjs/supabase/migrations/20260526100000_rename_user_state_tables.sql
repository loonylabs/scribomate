-- Migration: Rename per-(user, content) state tables from cnt_ to user_ prefix
-- Date: 2026-05-26
-- Plan: convention decision — user_* = jeglicher User-State (inkl. per-content)
--
-- Two tables move from the content domain to the user domain because they hold
-- per-user behavioural state (game session, audio resume position), not author
-- content:
--   cnt_adventure_sessions    → user_adventure_sessions
--   cnt_user_book_positions   → user_book_positions
--
-- Foreign-keys, RLS policies, indexes, triggers and grants are preserved by
-- PG's ALTER TABLE RENAME TO, but their *names* still contain the old prefix.
-- We rename them explicitly so future grep / Doku stays consistent.
--
-- Application code (repositories, routes, types, tests, docs) is updated in
-- the same commit. Generated database.types.ts is refreshed via
-- `npm run db:gen-types` after this migration is applied locally.

-- ============================================================================
-- 1. cnt_adventure_sessions → user_adventure_sessions
-- ============================================================================

ALTER TABLE public.cnt_adventure_sessions RENAME TO user_adventure_sessions;

-- Indexes
ALTER INDEX public.idx_cnt_adventure_sessions_user_id
    RENAME TO idx_user_adventure_sessions_user_id;
ALTER INDEX public.idx_cnt_adventure_sessions_adventure_id
    RENAME TO idx_user_adventure_sessions_adventure_id;
ALTER INDEX public.idx_cnt_adventure_sessions_active
    RENAME TO idx_user_adventure_sessions_active;

-- RLS policies
ALTER POLICY cnt_adventure_sessions_select       ON public.user_adventure_sessions RENAME TO user_adventure_sessions_select;
ALTER POLICY cnt_adventure_sessions_insert       ON public.user_adventure_sessions RENAME TO user_adventure_sessions_insert;
ALTER POLICY cnt_adventure_sessions_update       ON public.user_adventure_sessions RENAME TO user_adventure_sessions_update;
ALTER POLICY cnt_adventure_sessions_delete       ON public.user_adventure_sessions RENAME TO user_adventure_sessions_delete;
ALTER POLICY cnt_adventure_sessions_service_role ON public.user_adventure_sessions RENAME TO user_adventure_sessions_service_role;

-- Trigger
ALTER TRIGGER update_cnt_adventure_sessions_last_played
    ON public.user_adventure_sessions
    RENAME TO update_user_adventure_sessions_last_played;

-- Constraints (FKs, PK, UNIQUE, CHECK) — PG keeps their old names after table
-- rename. Rename explicitly so generated database.types.ts stays consistent.
ALTER TABLE public.user_adventure_sessions
    RENAME CONSTRAINT cnt_adventure_sessions_pkey
                   TO user_adventure_sessions_pkey;
ALTER TABLE public.user_adventure_sessions
    RENAME CONSTRAINT cnt_adventure_sessions_adventure_id_fkey
                   TO user_adventure_sessions_adventure_id_fkey;
ALTER TABLE public.user_adventure_sessions
    RENAME CONSTRAINT cnt_adventure_sessions_user_id_fkey
                   TO user_adventure_sessions_user_id_fkey;
ALTER TABLE public.user_adventure_sessions
    RENAME CONSTRAINT cnt_adventure_sessions_adventure_id_user_id_key
                   TO user_adventure_sessions_adventure_id_user_id_key;
ALTER TABLE public.user_adventure_sessions
    RENAME CONSTRAINT cnt_adventure_sessions_status_check
                   TO user_adventure_sessions_status_check;

-- Comment
COMMENT ON TABLE public.user_adventure_sessions IS
'Game session state per (user, adventure). One session per pair; restart wipes state and increments restart_count. RLS: strict user_id = auth.uid(). Moved from cnt_ to user_ on 2026-05-26 (user-state convention).';


-- ============================================================================
-- 2. cnt_user_book_positions → user_book_positions
-- ============================================================================

ALTER TABLE public.cnt_user_book_positions RENAME TO user_book_positions;

-- No secondary indexes — PK (user_id, book_id) is the only index.

-- RLS policies
ALTER POLICY cnt_user_book_positions_select       ON public.user_book_positions RENAME TO user_book_positions_select;
ALTER POLICY cnt_user_book_positions_insert       ON public.user_book_positions RENAME TO user_book_positions_insert;
ALTER POLICY cnt_user_book_positions_update       ON public.user_book_positions RENAME TO user_book_positions_update;
ALTER POLICY cnt_user_book_positions_delete       ON public.user_book_positions RENAME TO user_book_positions_delete;
ALTER POLICY cnt_user_book_positions_service_role ON public.user_book_positions RENAME TO user_book_positions_service_role;

-- Trigger
ALTER TRIGGER update_cnt_user_book_positions_updated_at
    ON public.user_book_positions
    RENAME TO update_user_book_positions_updated_at;

-- Constraints (PK, FKs, CHECK)
ALTER TABLE public.user_book_positions
    RENAME CONSTRAINT cnt_user_book_positions_pkey
                   TO user_book_positions_pkey;
ALTER TABLE public.user_book_positions
    RENAME CONSTRAINT cnt_user_book_positions_user_id_fkey
                   TO user_book_positions_user_id_fkey;
ALTER TABLE public.user_book_positions
    RENAME CONSTRAINT cnt_user_book_positions_book_id_fkey
                   TO user_book_positions_book_id_fkey;
ALTER TABLE public.user_book_positions
    RENAME CONSTRAINT cnt_user_book_positions_section_id_fkey
                   TO user_book_positions_section_id_fkey;
ALTER TABLE public.user_book_positions
    RENAME CONSTRAINT cnt_user_book_positions_position_seconds_check
                   TO user_book_positions_position_seconds_check;

-- Comment
COMMENT ON TABLE public.user_book_positions IS
'Per-user audio player resume position. One row per (user, book). Updated by the /listen/[bookId] player via PUT /api/books/[bookId]/listening-position (throttled ~10s + flush on unmount). Moved from cnt_ to user_ on 2026-05-26 (user-state convention).';
