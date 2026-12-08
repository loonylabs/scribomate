-- ============================================================================
-- Migration: Auto-stamp cms_blog_posts.published_at on first publish
-- Version: 20260505170000
-- Date: 2026-05-05
--
-- Purpose:
-- Atomic first-publish stamp via BEFORE UPDATE trigger. Eliminates the
-- read-then-write race condition where two concurrent first-publishes
-- could both stamp published_at.
--
-- Behavior:
--  - When is_published flips false → true and published_at IS NULL,
--    set published_at = NOW().
--  - Subsequent edits do not touch published_at.
--  - Admin can still pass an explicit published_at (e.g. backdating); the
--    trigger only fills in NULLs.
-- ============================================================================

CREATE OR REPLACE FUNCTION cms_blog_posts_stamp_published_at()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_published = true
     AND OLD.is_published = false
     AND NEW.published_at IS NULL THEN
    NEW.published_at = NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cms_blog_posts_stamp_published_at
  BEFORE UPDATE ON cms_blog_posts
  FOR EACH ROW
  WHEN (NEW.is_published IS DISTINCT FROM OLD.is_published)
  EXECUTE FUNCTION cms_blog_posts_stamp_published_at();

-- Same logic on INSERT (when create() ships is_published = true)
CREATE OR REPLACE FUNCTION cms_blog_posts_stamp_published_at_insert()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_published = true AND NEW.published_at IS NULL THEN
    NEW.published_at = NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cms_blog_posts_stamp_published_at_insert
  BEFORE INSERT ON cms_blog_posts
  FOR EACH ROW
  EXECUTE FUNCTION cms_blog_posts_stamp_published_at_insert();
