-- ============================================================================
-- Migration: Migrate RLS from is_public to cms_channel_books
-- Story: cms03_rls-security-migration
-- ============================================================================
-- Changes:
--   1. Data migration: existing public books → cms_channel_books
--   2. Drop old RLS policies (is_public-based)
--   3. Create new RLS policies (cms_channel_books-based)
--   4. Drop old columns + indexes from cnt_books
-- ============================================================================

-- ============================================================================
-- STEP 1: Data Migration
-- Move existing public books (is_public=true + slug NOT NULL) to cms_channel_books
-- Assigns to 'kids' channel as default (admin can reassign via CMS UI)
-- ============================================================================

INSERT INTO cms_channel_books (channel_id, book_id, locale, slug, seo_description, display_order)
SELECT
  (SELECT id FROM cms_channels WHERE name = 'kids' LIMIT 1),
  b.id,
  COALESCE(b.book_data->'book'->>'language', 'de'),
  b.slug,
  b.seo_description,
  ROW_NUMBER() OVER (ORDER BY b.created_at)
FROM cnt_books b
WHERE b.is_public = true
  AND b.slug IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM cms_channel_books cb WHERE cb.book_id = b.id
  );


-- ============================================================================
-- STEP 2: Drop old RLS policies
-- ============================================================================

-- cnt_books
DROP POLICY IF EXISTS cnt_books_select ON cnt_books;
DROP POLICY IF EXISTS cnt_books_select_anon ON cnt_books;

-- cnt_book_sections
DROP POLICY IF EXISTS cnt_book_sections_select ON cnt_book_sections;
DROP POLICY IF EXISTS cnt_book_sections_select_anon ON cnt_book_sections;

-- cnt_book_entities
DROP POLICY IF EXISTS cnt_book_entities_select ON cnt_book_entities;
DROP POLICY IF EXISTS cnt_book_entities_select_anon ON cnt_book_entities;

-- sys_jobs_export (public audio policy)
DROP POLICY IF EXISTS sys_jobs_export_select_public_audio ON sys_jobs_export;


-- ============================================================================
-- STEP 3: Create new RLS policies using cms_channel_books
-- ============================================================================

-- cnt_books: authenticated users see own + channel books
CREATE POLICY cnt_books_select ON cnt_books
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM cms_channel_books cb
      WHERE cb.book_id = cnt_books.id
    )
  );

-- cnt_books: anonymous see only channel books
CREATE POLICY cnt_books_select_anon ON cnt_books
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM cms_channel_books cb
      WHERE cb.book_id = cnt_books.id
    )
  );

-- cnt_book_sections: authenticated
CREATE POLICY cnt_book_sections_select ON cnt_book_sections
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM cnt_books b
      WHERE b.id = cnt_book_sections.book_id
      AND (
        b.user_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM cms_channel_books cb
          WHERE cb.book_id = b.id
        )
      )
    )
  );

-- cnt_book_sections: anonymous
CREATE POLICY cnt_book_sections_select_anon ON cnt_book_sections
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM cnt_books b
      WHERE b.id = cnt_book_sections.book_id
      AND EXISTS (
        SELECT 1 FROM cms_channel_books cb
        WHERE cb.book_id = b.id
      )
    )
  );

-- cnt_book_entities: authenticated
CREATE POLICY cnt_book_entities_select ON cnt_book_entities
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM cnt_books b
      WHERE b.id = cnt_book_entities.book_id
      AND (
        b.user_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM cms_channel_books cb
          WHERE cb.book_id = b.id
        )
      )
    )
  );

-- cnt_book_entities: anonymous
CREATE POLICY cnt_book_entities_select_anon ON cnt_book_entities
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM cnt_books b
      WHERE b.id = cnt_book_entities.book_id
      AND EXISTS (
        SELECT 1 FROM cms_channel_books cb
        WHERE cb.book_id = b.id
      )
    )
  );

-- sys_jobs_export: public audio for channel books
CREATE POLICY sys_jobs_export_select_public_audio ON sys_jobs_export
  FOR SELECT TO authenticated, anon
  USING (
    status = 'COMPLETED'
    AND export_type = 'section-audio'
    AND EXISTS (
      SELECT 1 FROM cms_channel_books cb
      WHERE cb.book_id = sys_jobs_export.book_id
    )
  );


-- ============================================================================
-- STEP 4: Drop old columns and indexes from cnt_books
-- ============================================================================

DROP INDEX IF EXISTS idx_cnt_books_is_public;
DROP INDEX IF EXISTS idx_cnt_books_slug;

ALTER TABLE cnt_books DROP COLUMN IF EXISTS is_public;
ALTER TABLE cnt_books DROP COLUMN IF EXISTS slug;
ALTER TABLE cnt_books DROP COLUMN IF EXISTS seo_description;


-- ============================================================================
-- SUMMARY
-- ============================================================================
-- 1. Migrated existing public books to cms_channel_books (kids channel default)
-- 2. Replaced 7 RLS policies:
--    - cnt_books: 2 policies (auth + anon) now use cms_channel_books
--    - cnt_book_sections: 2 policies (auth + anon) now use cms_channel_books
--    - cnt_book_entities: 2 policies (auth + anon) now use cms_channel_books
--    - sys_jobs_export: 1 policy (public audio) now uses cms_channel_books
-- 3. Removed from cnt_books: is_public, slug, seo_description columns + indexes
-- ============================================================================
