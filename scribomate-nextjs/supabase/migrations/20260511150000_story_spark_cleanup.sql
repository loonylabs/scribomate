-- Story Spark Cleanup (Plan 1 Foundation)
--
-- Removes the legacy Story-Spark stack:
--   - Story-Spark-specific config + session tables (cfg_story_spark_tags, sess_story_spark*)
--   - JSONB residue in cnt_books.book_data (storySparkConfig, legacy creationMode='story-spark')
--   - In-flight or completed pipeline rows with kind='story-spark'
--
-- After this migration, Story Spark lives on the Whiteboard pipeline with a
-- new `book_data.book.sparkSeed` JSONB marker (added by application code,
-- no schema change needed).
--
-- See: STORY-SPARK-REIMAGINED.md (internal wiki, not published)

BEGIN;

-- 1. Drop Story-Spark-specific tables (CASCADE removes dependent FKs/policies)
DROP TABLE IF EXISTS sess_story_spark_history CASCADE;
DROP TABLE IF EXISTS sess_story_spark         CASCADE;
DROP TABLE IF EXISTS cfg_story_spark_tags     CASCADE;

-- 2. Clean residual Story-Spark fields out of cnt_books.book_data and
--    rename creationMode from 'story-spark' → 'spark' (new architecture).
UPDATE cnt_books
SET book_data = jsonb_set(
      book_data #- '{book,storySparkConfig}',
      '{book,creationMode}',
      '"spark"'::jsonb,
      true
    )
WHERE book_data->'book'->>'creationMode' = 'story-spark';

-- 3. Drop pipeline-job rows for the deprecated kind.
--    Children (sys_jobs_llm) are removed via existing FK CASCADE.
DELETE FROM sys_jobs_pipeline WHERE kind = 'story-spark';

COMMIT;

-- Apply locally (non-destructive, keeps other dev data):
--   docker exec -i supabase_db_scribomate-backend psql -U postgres -d postgres \
--     < supabase/migrations/20260511150000_story_spark_cleanup.sql
