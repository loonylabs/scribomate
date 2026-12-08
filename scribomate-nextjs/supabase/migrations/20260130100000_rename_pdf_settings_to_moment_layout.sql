-- Migration: Rename pdfSettings → momentLayout in book_data.illustration
-- Also renames nested field momentPositions → momentPlacements
--
-- This migration transforms the JSONB structure in cnt_books.book_data:
--   illustration.pdfSettings → illustration.momentLayout
--   illustration.pdfSettings.momentPositions → illustration.momentLayout.momentPlacements

UPDATE cnt_books
SET book_data = jsonb_set(
  book_data #- '{illustration,pdfSettings}',
  '{illustration,momentLayout}',
  CASE
    WHEN book_data->'illustration'->'pdfSettings'->'momentPositions' IS NOT NULL
    THEN (
      (book_data->'illustration'->'pdfSettings') - 'momentPositions'
      || jsonb_build_object('momentPlacements', book_data->'illustration'->'pdfSettings'->'momentPositions')
    )
    ELSE book_data->'illustration'->'pdfSettings'
  END
)
WHERE book_data->'illustration'->'pdfSettings' IS NOT NULL;
