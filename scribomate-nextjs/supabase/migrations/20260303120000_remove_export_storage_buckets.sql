-- Remove unused Supabase export storage buckets (GDS02)
-- Since switching to Google Drive (BYOS), these 4 export buckets are no longer used.
-- No legacy data exists in these buckets.
-- The 6 asset buckets (sound-effects, background-music, etc.) remain untouched.

-- Step 1: Drop RLS policies (must happen before bucket removal)
DO $$ BEGIN
  -- exp-book-pdf
  DROP POLICY IF EXISTS "Users can read own PDF exports" ON storage.objects;
  DROP POLICY IF EXISTS "Users can delete own PDF exports" ON storage.objects;

  -- exp-book-audio
  DROP POLICY IF EXISTS "Users can read own audio exports" ON storage.objects;
  DROP POLICY IF EXISTS "Users can delete own audio exports" ON storage.objects;

  -- exp-book-images
  DROP POLICY IF EXISTS "Users can read own book images" ON storage.objects;
  DROP POLICY IF EXISTS "Users can delete own book images" ON storage.objects;

  -- exp-book-videos
  DROP POLICY IF EXISTS "Users can read own book videos" ON storage.objects;
  DROP POLICY IF EXISTS "Users can delete own book videos" ON storage.objects;
END $$;

-- Steps 2+3 skipped: Supabase Cloud blocks direct SQL access to storage.objects and storage.buckets.
-- Bucket deletion must be done manually via the Supabase Dashboard (Storage section).
-- Buckets to delete manually: exp-book-pdf, exp-book-audio, exp-book-images, exp-book-videos
-- No legacy data exists in these buckets (see GDS02 decision).
