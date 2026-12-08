-- R39 backfill: populate `entityId` on `book_data.illustration.characters[]`
-- by matching overlay entries against `cnt_entities` through the
-- `cnt_book_entities` pivot. Must run BEFORE the drop migration
-- (20260419100000_r39_drop_concept_characters_and_illustration_legacy.sql)
-- which strips `name`, `gender`, `species`, `details`, `description` from
-- overlay entries.
--
-- Why: R37 phase 1 backfilled `cnt_entities` + pivot rows but never wrote the
-- resulting entity id back into the existing overlay arrays. Without this
-- link the R39 UI cannot route Base-edit (gender/species/details) or Book-
-- override patches to the correct entity, because the hook keys on
-- `overlay.entityId`.
--
-- Match order (per overlay entry, per book):
--   1. `overlay.name == cnt_entities.name` (exact, case-sensitive)
--   2. `overlay.visualDescription == cnt_entities.data.visualDescription`
--      (fallback for renamed characters where name diverged between
--      entity store and overlay)
-- Entries that already carry a non-empty `entityId` are left untouched.
-- Entries with no match keep their current shape (no `entityId`) — the UI
-- will show them without entity enrichment and the Book-override feature
-- will fall back to the existing "no entity linked" toast.

UPDATE cnt_books b
SET book_data = jsonb_set(
  book_data,
  '{illustration,characters}',
  (
    SELECT jsonb_agg(
      CASE
        WHEN (c ? 'entityId') AND COALESCE(c->>'entityId', '') <> '' THEN c
        ELSE c || COALESCE(
          (SELECT jsonb_build_object('entityId', e.id::text)
           FROM cnt_book_entities be
           JOIN cnt_entities e ON e.id = be.entity_id
           WHERE be.book_id = b.id
             AND e.entity_type = 'character'
             AND e.name = (c->>'name')
           LIMIT 1),
          (SELECT jsonb_build_object('entityId', e.id::text)
           FROM cnt_book_entities be
           JOIN cnt_entities e ON e.id = be.entity_id
           WHERE be.book_id = b.id
             AND e.entity_type = 'character'
             AND COALESCE(e.data->>'visualDescription', '') <> ''
             AND COALESCE(c->>'visualDescription', '') <> ''
             AND (e.data->>'visualDescription') = (c->>'visualDescription')
           LIMIT 1),
          '{}'::jsonb
        )
      END
    )
    FROM jsonb_array_elements(book_data->'illustration'->'characters') AS c
  )
)
WHERE jsonb_array_length(COALESCE(book_data->'illustration'->'characters', '[]'::jsonb)) > 0;

-- Report coverage. We don't RAISE EXCEPTION on unmatched overlays because
-- some legitimately have no entity (e.g. entities never extracted for a
-- given book). The drop migration that runs next will keep them shape-slim
-- without entityId; the UI handles that path by showing the legacy toast
-- when a Book-override is attempted.
DO $$
DECLARE
  total_overlays INT;
  matched INT;
  unmatched INT;
  row_rec RECORD;
BEGIN
  SELECT COUNT(*) INTO total_overlays
  FROM cnt_books b
  CROSS JOIN LATERAL jsonb_array_elements(
    COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
  ) c;

  SELECT COUNT(*) INTO matched
  FROM cnt_books b
  CROSS JOIN LATERAL jsonb_array_elements(
    COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
  ) c
  WHERE (c ? 'entityId') AND COALESCE(c->>'entityId', '') <> '';

  unmatched := total_overlays - matched;

  RAISE NOTICE 'R39 overlay-entityId backfill: % of % overlays matched (% without entityId)',
    matched, total_overlays, unmatched;

  IF unmatched > 0 THEN
    FOR row_rec IN
      SELECT b.id AS book_id, c->>'name' AS overlay_name
      FROM cnt_books b
      CROSS JOIN LATERAL jsonb_array_elements(
        COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
      ) c
      WHERE NOT (c ? 'entityId') OR COALESCE(c->>'entityId', '') = ''
    LOOP
      RAISE NOTICE '  unmatched overlay: book=% name=%',
        row_rec.book_id, COALESCE(row_rec.overlay_name, '<no name>');
    END LOOP;
  END IF;
END $$;
