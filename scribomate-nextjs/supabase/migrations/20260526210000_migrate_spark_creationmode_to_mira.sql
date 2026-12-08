-- Migrate historical Story-Spark books to the Mira-Cards creationMode marker.
--
-- Context: Story Spark was deleted on 2026-05-26 (commit 3d456bf97) and
-- replaced by Mira Cards. As of this migration, prod DB has:
--   - 36 cnt_books with book_data->book->>creationMode = 'spark'
--   - 0 cnt_books with book_data->book->>creationMode = 'story-spark'
--
-- Story Spark's brand is gone, so these legacy rows should surface in the UI
-- as "Mira Cards" books (consistent badge, no orphan brand). The underlying
-- content (sections, illustrations, whiteboard concepts) is unchanged — only
-- the marker.
--
-- This migration also catches any 'story-spark' (legacy hyphenated) values
-- defensively (0 rows expected, but cheap to include in case of IndexedDB-
-- PWA-cache sync or test fixtures leaking back).
--
-- After this migration ships:
--   - All references to 'spark' / 'story-spark' in src/ Type-Unions can be
--     removed (no values exist anywhere)
--   - initPhase.ts + book-data.repository.ts creationMode-preservation
--     allowlists shrink to just 'mira'

-- Also normalises the inconsistent 'mira-cards' marker (written by
-- mode-type-selection before the user reaches the pipeline) to the canonical
-- 'mira' (what /api/mira-cards/*/initiate persists post-pipeline). Both
-- values were semantically identical; one canonical marker.
UPDATE cnt_books
SET book_data = jsonb_set(book_data, '{book,creationMode}', '"mira"')
WHERE book_data->'book'->>'creationMode' IN ('spark', 'story-spark', 'mira-cards');
