-- Migration: Remove deprecated transition types from book_data
--
-- Replaces deprecated per-clip transition types in cnt_books.book_data:
--   - bubble-wipe  → dissolve
--   - star-wipe    → dissolve
--   - clock-wipe   → dissolve
--   - page-turn    → dissolve
-- NOTE: background-blur is intentionally kept — it has unique frosted-glass
-- behaviour in TextOverlay.tsx (backdropFilter) distinct from regular blur.
--
-- These transitions have been removed from the UI and codebase.
-- Data migration ensures no orphaned/unknown types remain in stored timelines.

UPDATE cnt_books
SET book_data = replace(book_data::text, '"bubble-wipe"', '"dissolve"')::jsonb
WHERE book_data::text LIKE '%bubble-wipe%';

UPDATE cnt_books
SET book_data = replace(book_data::text, '"star-wipe"', '"dissolve"')::jsonb
WHERE book_data::text LIKE '%star-wipe%';

UPDATE cnt_books
SET book_data = replace(book_data::text, '"clock-wipe"', '"dissolve"')::jsonb
WHERE book_data::text LIKE '%clock-wipe%';

UPDATE cnt_books
SET book_data = replace(book_data::text, '"page-turn"', '"dissolve"')::jsonb
WHERE book_data::text LIKE '%page-turn%';
