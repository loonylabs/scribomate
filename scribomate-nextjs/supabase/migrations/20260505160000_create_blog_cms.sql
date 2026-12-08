-- ============================================================================
-- Migration: Create Blog CMS
-- Version: 20260505160000
-- Date: 2026-05-05
--
-- Purpose:
-- 1. Add table cms_blog_posts for the public blog (multilingual via locale +
--    translation_group_id pattern, mirrors cms_channel_books).
-- 2. Create public bucket cms-blog-assets for cover images and Tiptap-embedded
--    inline images.
--
-- Design decisions:
-- - One row per (slug, locale). Translations linked via translation_group_id.
-- - content stored as Tiptap JSON in JSONB.
-- - Public read only when is_published = true (RLS).
-- - Admin write goes via service role (no INSERT/UPDATE/DELETE policies).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- STEP 1: Create cms_blog_posts table
-- ----------------------------------------------------------------------------

CREATE TABLE cms_blog_posts (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  translation_group_id  UUID NOT NULL DEFAULT gen_random_uuid(),
  locale                VARCHAR(5) NOT NULL,
  slug                  VARCHAR(255) NOT NULL,
  title                 TEXT NOT NULL,
  excerpt               TEXT,
  content               JSONB NOT NULL DEFAULT '{}'::jsonb,
  cover_image_url       TEXT,
  cover_image_alt       TEXT,
  tags                  TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  reading_time_minutes  INT,
  seo_title             TEXT,
  seo_description       TEXT,
  seo_keywords          TEXT[],
  is_published          BOOLEAN NOT NULL DEFAULT false,
  published_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE cms_blog_posts IS 'Public blog posts with multilingual support via translation_group_id';
COMMENT ON COLUMN cms_blog_posts.translation_group_id IS 'Links translations of the same post across locales (used for hreflang tags)';
COMMENT ON COLUMN cms_blog_posts.locale IS 'Language variant: de=German, en=English';
COMMENT ON COLUMN cms_blog_posts.slug IS 'URL-safe slug, unique per (slug, locale)';
COMMENT ON COLUMN cms_blog_posts.content IS 'Tiptap editor JSON output, rendered to HTML on read';
COMMENT ON COLUMN cms_blog_posts.tags IS 'Tag list (lowercased) for filtering and SEO';
COMMENT ON COLUMN cms_blog_posts.reading_time_minutes IS 'Auto-calculated from content word count (200 wpm)';
COMMENT ON COLUMN cms_blog_posts.is_published IS 'Only published posts are visible to anon users';
COMMENT ON COLUMN cms_blog_posts.published_at IS 'Set when first published; not updated on subsequent edits';

-- ----------------------------------------------------------------------------
-- STEP 2: Indexes
-- ----------------------------------------------------------------------------

CREATE UNIQUE INDEX idx_cms_blog_posts_slug_locale
  ON cms_blog_posts(slug, locale);

CREATE INDEX idx_cms_blog_posts_published
  ON cms_blog_posts(published_at DESC NULLS LAST)
  WHERE is_published = true;

CREATE INDEX idx_cms_blog_posts_translation_group
  ON cms_blog_posts(translation_group_id);

CREATE INDEX idx_cms_blog_posts_locale
  ON cms_blog_posts(locale);

-- ----------------------------------------------------------------------------
-- STEP 3: RLS - public read for published posts
-- ----------------------------------------------------------------------------

ALTER TABLE cms_blog_posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY cms_blog_posts_select_public
  ON cms_blog_posts FOR SELECT
  TO authenticated, anon
  USING (is_published = true);

-- Admin writes go via service role (no policies needed for INSERT/UPDATE/DELETE).

-- ----------------------------------------------------------------------------
-- STEP 4: updated_at trigger
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cms_blog_posts_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cms_blog_posts_updated_at
  BEFORE UPDATE ON cms_blog_posts
  FOR EACH ROW
  EXECUTE FUNCTION cms_blog_posts_set_updated_at();

-- ----------------------------------------------------------------------------
-- STEP 5: Create public storage bucket for blog assets (images only)
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cms-blog-assets',
  'cms-blog-assets',
  true,                  -- PUBLIC bucket - no auth required for read
  5242880,               -- 5 MB max per image
  ARRAY['image/jpeg','image/png','image/webp','image/gif']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- STEP 6: Storage RLS - public read, service-role-only writes
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can read cms-blog-assets" ON storage.objects;
CREATE POLICY "Anyone can read cms-blog-assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'cms-blog-assets');
