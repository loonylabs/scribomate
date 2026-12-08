-- Migration: Unify book_data.book language key
--
-- Some books use book_data.book.bookLanguage (Book Creator, Story Spark),
-- others use book_data.book.language (Whiteboard). Standardize to "language".

UPDATE "public"."cnt_books"
SET "book_data" = jsonb_set(
  "book_data",
  '{book}',
  ("book_data"->'book') - 'bookLanguage' || jsonb_build_object('language', "book_data"->'book'->'bookLanguage')
)
WHERE "book_data"->'book'->>'bookLanguage' IS NOT NULL
  AND "book_data"->'book'->>'language' IS NULL;

-- For books that somehow have BOTH keys, keep 'language' and drop 'bookLanguage'
UPDATE "public"."cnt_books"
SET "book_data" = jsonb_set(
  "book_data",
  '{book}',
  ("book_data"->'book') - 'bookLanguage'
)
WHERE "book_data"->'book'->>'bookLanguage' IS NOT NULL
  AND "book_data"->'book'->>'language' IS NOT NULL;
