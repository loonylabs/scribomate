-- Add show_cta flag to cms_blog_posts.
-- Allows editors to disable the trial CTA on individual posts (default: on).
ALTER TABLE cms_blog_posts
  ADD COLUMN IF NOT EXISTS show_cta boolean NOT NULL DEFAULT true;
