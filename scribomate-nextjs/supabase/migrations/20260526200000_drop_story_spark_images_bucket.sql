-- Migration: Drop story-spark-images Storage Bucket
-- Date: 2026-05-26
-- Context: Story Spark replaced by Mira Cards (see MIRA_CARDS.md (internal wiki, not published)).
--          Mira images live in the new `mira-cards-images` bucket (migration
--          20260526120000). The old `story-spark-images` bucket is no longer
--          referenced by any code path → drop it.
--
-- Existing Story-Spark schema migrations are NOT reverted (historical record
-- preserved). This migration only removes the storage bucket + its policy.
--
-- NOTE on storage.objects on Cloud:
--   On a Supabase Cloud instance, direct `DELETE FROM storage.objects` is
--   denied at SQL level (SQLSTATE 42501) — Storage objects must be removed
--   via the Storage API or the Dashboard. Local Docker doesn't enforce that,
--   which is why an earlier version of this migration ran fine in dev but
--   failed on `npx supabase db push`. We now skip object-deletion in SQL
--   and rely on the bucket drop being a no-op-or-FK-error: if the Cloud
--   bucket is empty (typical for a feature that never reached production),
--   the DROP succeeds; if it isn't, the operator must empty it via the
--   Dashboard first and re-run the push.

-- 1. Drop RLS policy on storage.objects for the bucket
DROP POLICY IF EXISTS "Authenticated read access to story-spark-images" ON storage.objects;

-- 2. Drop the bucket + its objects.
--    Cloud denies BOTH storage.objects AND storage.buckets writes from the
--    SQL editor (SQLSTATE 42501). Local Docker doesn't enforce that. We
--    therefore wrap both statements in DO-blocks that swallow the
--    insufficient_privilege error so the migration always succeeds.
--
--    On Cloud the operator must finish the cleanup manually via the
--    Supabase Dashboard → Storage → "story-spark-images" → delete bucket.
--    Locally the bucket gets dropped here cleanly.
DO $$
BEGIN
  BEGIN
    DELETE FROM storage.objects WHERE bucket_id = 'story-spark-images';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping in-SQL object deletion (Cloud restriction).';
  END;
END $$;

DO $$
BEGIN
  BEGIN
    DELETE FROM storage.buckets WHERE id = 'story-spark-images';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping in-SQL bucket deletion (Cloud restriction). Delete the story-spark-images bucket via the Supabase Dashboard.';
  END;
END $$;
