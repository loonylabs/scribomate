-- ============================================================================
-- Migration: Blog Categories (Topic Cluster Architecture)
-- Version: 20260506100000
-- Date: 2026-05-06
--
-- Purpose:
-- Add `category` column to cms_blog_posts to support the topic-cluster
-- architecture (5 categories with /blog/[category]/[slug] URLs).
--
-- Source of truth for the slug enum is the TS config file
-- src/lib/config/blog-categories.config.ts. The CHECK constraint mirrors
-- it; both must be updated when adding categories.
-- ============================================================================

-- 1. Add nullable column.
ALTER TABLE cms_blog_posts
  ADD COLUMN IF NOT EXISTS category TEXT;

COMMENT ON COLUMN cms_blog_posts.category IS
  'Topic cluster slug. Permanent (URL component). One of: personalisierte-geschichten, magie-des-erzaehlens, selbst-schreiben, wenn-die-zeit-fehlt, ideen-und-inspiration. Mirror in src/lib/config/blog-categories.config.ts.';

-- 2. Backfill existing test post.
UPDATE cms_blog_posts
  SET category = 'personalisierte-geschichten'
  WHERE slug = 'personalisierte-kindergeschichten-erstellen'
    AND category IS NULL;

-- 3. Make column NOT NULL (only safe after backfill above).
ALTER TABLE cms_blog_posts
  ALTER COLUMN category SET NOT NULL;

-- 4. CHECK constraint to enforce valid category slugs at the DB level.
--    Must be updated alongside the TS config when adding categories.
ALTER TABLE cms_blog_posts
  ADD CONSTRAINT cms_blog_posts_category_valid
  CHECK (category IN (
    'personalisierte-geschichten',
    'magie-des-erzaehlens',
    'selbst-schreiben',
    'wenn-die-zeit-fehlt',
    'ideen-und-inspiration'
  ));

-- 5. Partial index for category-filtered queries on the public side
--    (loadPublishedByCategory). Locale included since pillar pages
--    filter by both.
CREATE INDEX IF NOT EXISTS idx_cms_blog_posts_category_locale
  ON cms_blog_posts(category, locale)
  WHERE is_published = true;
