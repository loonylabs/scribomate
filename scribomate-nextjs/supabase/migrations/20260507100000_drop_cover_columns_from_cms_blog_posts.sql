-- Drop manual cover columns from cms_blog_posts.
--
-- Rationale: blog covers are now auto-generated per category via Satori
-- (see src/lib/blog/cover-designs/ + the per-post opengraph-image route).
-- The admin UI no longer offers a cover-upload field; the columns are
-- unused and would only invite drift. Drop them.
--
-- Old uploaded cover files in the cms-blog-assets storage bucket can be
-- pruned in a separate maintenance step — they are no longer referenced.
ALTER TABLE cms_blog_posts DROP COLUMN IF EXISTS cover_image_url;
ALTER TABLE cms_blog_posts DROP COLUMN IF EXISTS cover_image_alt;
