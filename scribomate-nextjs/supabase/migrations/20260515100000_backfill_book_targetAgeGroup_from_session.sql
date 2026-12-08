-- Backfill book_data.book.targetAgeGroup from sess_whiteboard.session_data.context.targetAgeGroup
--
-- Context: Whiteboard-Flow used to write targetAgeGroup only into the whiteboard session
-- (sess_whiteboard.session_data.context.targetAgeGroup) and never mirrored it onto the canonical
-- cnt_books.book_data.book.targetAgeGroup. Consequence: Adventure-Mode eligibility, SEO routes,
-- thumbnail-export and every other consumer that reads from book_data saw an empty field on all
-- whiteboard books. Story-Spark already writes to book_data correctly (sparkSeedDispatch.ts).
--
-- This migration mirrors the session value onto book_data for every cnt_books row that:
--   1. Does NOT already have book_data.book.targetAgeGroup set
--   2. Has a linked sess_whiteboard row with a non-null context.targetAgeGroup
--
-- When multiple sessions exist per book, the most recently updated session wins.
--
-- Idempotent: re-running has no effect because the WHERE-filter excludes already-patched rows.
-- Non-destructive: sess_whiteboard.session_data is NOT modified — the session field is left as
-- defense-in-depth in case of code rollback. Code-cleanup of the session field happens in the
-- same PR; the orphan JSON key in session_data is harmless dead data.

UPDATE cnt_books c
SET book_data = jsonb_set(
  COALESCE(c.book_data, '{}'::jsonb),
  '{book,targetAgeGroup}',
  to_jsonb(s.age_value),
  true
)
FROM (
  SELECT DISTINCT ON (sw.book_id)
    sw.book_id,
    sw.session_data -> 'context' ->> 'targetAgeGroup' AS age_value
  FROM sess_whiteboard sw
  WHERE sw.session_data -> 'context' ->> 'targetAgeGroup' IS NOT NULL
    AND sw.book_id IS NOT NULL
  ORDER BY sw.book_id, sw.updated_at DESC
) s
WHERE c.id = s.book_id
  AND (c.book_data -> 'book' ->> 'targetAgeGroup') IS NULL;
