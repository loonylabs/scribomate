-- R39 — Drop legacy character storage from book_data JSONB.
--
-- After this migration, cnt_entities is the only home for character
-- metadata. Three JSONB sub-trees are removed:
--
--   1. book_data.book.whiteboardStoryConfig.concept.mainCharacter
--   2. book_data.book.whiteboardStoryConfig.concept.supportingCharacters
--   3. book_data.concept.mainCharacter                (Story-Spark path)
--   4. book_data.illustration.characters[i].{name, gender, species,
--      details, description}   (per-element in the characters array)
--
-- Pre-conditions:
--   * R37 phase-1 SQL migration has run on every Whiteboard book so its
--     characters live in cnt_entities (zero `remaining_candidates`).
--   * R39 code is deployed: every reader already prefers the entity
--     store; every writer already skips these fields.
--
-- Idempotent: once a row has the keys removed, subsequent runs are a
-- no-op (the WHERE clauses filter them out).
--
-- Verification: a final DO-block re-counts the residuals and RAISES if
-- the migration left anything behind.

-- 1. Whiteboard-Concept character fields
UPDATE cnt_books
SET book_data = book_data
  #- '{book,whiteboardStoryConfig,concept,mainCharacter}'
  #- '{book,whiteboardStoryConfig,concept,supportingCharacters}'
WHERE book_data->'book'->'whiteboardStoryConfig'->'concept' ? 'mainCharacter'
   OR book_data->'book'->'whiteboardStoryConfig'->'concept' ? 'supportingCharacters';

-- 2. Story-Spark-Concept mainCharacter
UPDATE cnt_books
SET book_data = book_data #- '{concept,mainCharacter}'
WHERE book_data->'concept' ? 'mainCharacter';

-- 3. Illustration-overlay legacy identity fields per character element.
-- jsonb_set replaces characters[] with a reduced copy built via jsonb_agg.
-- COALESCE on both sides: tolerate rows with no illustration block AND
-- rows with an empty characters array.
UPDATE cnt_books
SET book_data = jsonb_set(
  book_data,
  '{illustration,characters}',
  COALESCE(
    (
      SELECT jsonb_agg(
        (c - 'name' - 'gender' - 'species' - 'details' - 'description')
      )
      FROM jsonb_array_elements(book_data->'illustration'->'characters') AS c
    ),
    '[]'::jsonb
  )
)
WHERE jsonb_array_length(COALESCE(book_data->'illustration'->'characters', '[]'::jsonb)) > 0
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(book_data->'illustration'->'characters') AS c
    WHERE c ? 'name' OR c ? 'gender' OR c ? 'species' OR c ? 'details' OR c ? 'description'
  );

-- 4. Verify — RAISE if any residual keys remain.
DO $$
DECLARE
  residual_concept_wb INT;
  residual_concept_ss INT;
  residual_illus INT;
BEGIN
  SELECT COUNT(*) INTO residual_concept_wb FROM cnt_books
  WHERE book_data->'book'->'whiteboardStoryConfig'->'concept' ? 'mainCharacter'
     OR book_data->'book'->'whiteboardStoryConfig'->'concept' ? 'supportingCharacters';

  SELECT COUNT(*) INTO residual_concept_ss FROM cnt_books
  WHERE book_data->'concept' ? 'mainCharacter';

  SELECT COUNT(*) INTO residual_illus FROM cnt_books
  WHERE EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(book_data->'illustration'->'characters', '[]'::jsonb)) AS c
    WHERE c ? 'name' OR c ? 'gender' OR c ? 'species' OR c ? 'details' OR c ? 'description'
  );

  RAISE NOTICE 'R39 drop: whiteboard-concept residuals=%, story-spark-concept residuals=%, illustration-legacy residuals=%',
    residual_concept_wb, residual_concept_ss, residual_illus;

  IF residual_concept_wb > 0 OR residual_concept_ss > 0 OR residual_illus > 0 THEN
    RAISE EXCEPTION 'R39 migration incomplete — residual keys still present after drop';
  END IF;
END $$;
