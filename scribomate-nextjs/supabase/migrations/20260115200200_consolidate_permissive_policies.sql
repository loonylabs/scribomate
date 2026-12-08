-- ============================================================================
-- Migration: Consolidate multiple permissive SELECT policies
-- ============================================================================
-- Priority: MEDIUM (Performance Optimization)
-- Issue: Multiple permissive policies for the same role/action cause
--        double evaluation overhead when both policies are checked
-- Impact: Minor performance improvement for SELECT queries
-- Reference: Supabase Performance Advisor Report 2026-01-15
--
-- Affected tables:
--   - cnt_books: cnt_books_select + cnt_books_select_public
--   - cnt_book_entities: cnt_book_entities_select + cnt_book_entities_select_public
--   - cnt_book_sections: cnt_book_sections_select + cnt_book_sections_select_public
--   - sys_jobs_export: sys_jobs_export_select_own + sys_jobs_export_select_public_audio
--
-- Fix Strategy:
--   - For authenticated users: Combine own + public into single OR condition
--   - For anon users: Keep public-only policy
--   - For sys_jobs_export: Keep separate due to complex conditions
-- ============================================================================

-- ============================================================================
-- SECTION 1: cnt_books
-- ============================================================================
-- Consolidate: authenticated sees own books OR public books in one query

DROP POLICY IF EXISTS cnt_books_select ON cnt_books;
DROP POLICY IF EXISTS cnt_books_select_public ON cnt_books;

-- Authenticated users: own books OR public books
CREATE POLICY cnt_books_select ON cnt_books
    FOR SELECT TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR is_public = true
    );

-- Anonymous users: public books only
CREATE POLICY cnt_books_select_anon ON cnt_books
    FOR SELECT TO anon
    USING (is_public = true);


-- ============================================================================
-- SECTION 2: cnt_book_entities
-- ============================================================================
-- Note: This table has no user_id - ownership is via book_id -> cnt_books
-- Consolidate: authenticated sees entities from own books OR public books

DROP POLICY IF EXISTS cnt_book_entities_select ON cnt_book_entities;
DROP POLICY IF EXISTS cnt_book_entities_select_public ON cnt_book_entities;

-- Authenticated users: entities from own books OR public books
CREATE POLICY cnt_book_entities_select ON cnt_book_entities
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_entities.book_id
            AND (
                cnt_books.user_id = (SELECT auth.uid())
                OR cnt_books.is_public = true
            )
        )
    );

-- Anonymous users: entities from public books only
CREATE POLICY cnt_book_entities_select_anon ON cnt_book_entities
    FOR SELECT TO anon
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_entities.book_id
            AND cnt_books.is_public = true
        )
    );


-- ============================================================================
-- SECTION 3: cnt_book_sections
-- ============================================================================
-- Note: This table has no user_id - ownership is via book_id -> cnt_books
-- Consolidate: authenticated sees sections from own books OR public books

DROP POLICY IF EXISTS cnt_book_sections_select ON cnt_book_sections;
DROP POLICY IF EXISTS cnt_book_sections_select_public ON cnt_book_sections;

-- Authenticated users: sections from own books OR public books
CREATE POLICY cnt_book_sections_select ON cnt_book_sections
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_sections.book_id
            AND (
                cnt_books.user_id = (SELECT auth.uid())
                OR cnt_books.is_public = true
            )
        )
    );

-- Anonymous users: sections from public books only
CREATE POLICY cnt_book_sections_select_anon ON cnt_book_sections
    FOR SELECT TO anon
    USING (
        EXISTS (
            SELECT 1 FROM cnt_books
            WHERE cnt_books.id = cnt_book_sections.book_id
            AND cnt_books.is_public = true
        )
    );


-- ============================================================================
-- SECTION 4: sys_jobs_export
-- ============================================================================
-- NOTE: Keeping separate policies due to complex conditions
-- The public audio policy has specific status/export_type requirements
-- that don't fit cleanly into a single OR condition.
--
-- Existing policies (from Phase 2):
--   - sys_jobs_export_select_own: user_id = (SELECT auth.uid())
--   - sys_jobs_export_select_public_audio: Complex condition for public audio
--
-- No changes needed - the performance impact is minimal and the
-- separation provides clearer security semantics.


-- ============================================================================
-- SUMMARY
-- ============================================================================
-- Consolidated 6 policies into 6 policies (3 tables x 2 roles):
--
-- cnt_books:
--   BEFORE: cnt_books_select (authenticated) + cnt_books_select_public (anon, authenticated)
--   AFTER:  cnt_books_select (authenticated, combined) + cnt_books_select_anon (anon)
--
-- cnt_book_entities:
--   BEFORE: cnt_book_entities_select (authenticated) + cnt_book_entities_select_public (anon, authenticated)
--   AFTER:  cnt_book_entities_select (authenticated, combined) + cnt_book_entities_select_anon (anon)
--
-- cnt_book_sections:
--   BEFORE: cnt_book_sections_select (authenticated) + cnt_book_sections_select_public (anon, authenticated)
--   AFTER:  cnt_book_sections_select (authenticated, combined) + cnt_book_sections_select_anon (anon)
--
-- sys_jobs_export:
--   Unchanged - complex conditions warrant separate policies
--
-- Benefits:
--   - Authenticated users: Single policy evaluation instead of two
--   - Clear separation between authenticated and anonymous access
--   - Maintained security: anon can only see public content
-- ============================================================================
