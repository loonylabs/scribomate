-- Migration: SEO Metadata → Platform Buckets
--
-- The book-level SEO object at `cnt_books.book_data.book.seo` is being
-- restructured from a flat YouTube-only shape:
--
--   { title, description, shortDescription?, tags, videoFilename, generatedAt }
--
-- into a per-platform container:
--
--   { youtube?: <flat shape>, tiktok?: <social shape>, instagram?: <social shape> }
--
-- This migration moves any existing flat SEO object verbatim into the
-- `youtube` bucket. `tiktok` and `instagram` are NOT pre-populated — they
-- are created lazily when the user generates them.
--
-- Idempotent: only fires when the old flat shape is present (detected via
-- the presence of a top-level `title` key in `seo`) AND the new `youtube`
-- bucket has not already been written. Re-running the migration is a no-op.
--
-- Series + episode SEO (SeriesData.seo, EpisodeData.seo) is NOT touched — those
-- continue to use the flat `SeoMetadata` shape (YouTube-playlist-only).

UPDATE cnt_books
SET book_data = jsonb_set(
  book_data,
  '{book,seo}',
  jsonb_build_object('youtube', book_data->'book'->'seo')
)
WHERE book_data->'book'->'seo' IS NOT NULL
  AND (book_data->'book'->'seo') ? 'title'
  AND NOT ((book_data->'book'->'seo') ? 'youtube');
