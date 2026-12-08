-- Remove export expiration system entirely
--
-- Context: GDrive files are user-owned (BYOS pattern) — no auto-deletion needed.
-- Admin assets (SFX, music) should persist indefinitely.
-- No Supabase export legacy data exists.
-- The cleanup-exports cron job is being removed.

-- 1. Make expires_at nullable (currently NOT NULL with default)
ALTER TABLE sys_jobs_export
  ALTER COLUMN expires_at DROP NOT NULL;

-- 2. Remove the automatic 180-day default
ALTER TABLE sys_jobs_export
  ALTER COLUMN expires_at DROP DEFAULT;

-- 3. Set all existing records to NULL (no expiration)
UPDATE sys_jobs_export
SET expires_at = NULL
WHERE expires_at IS NOT NULL;

-- 4. Drop the cleanup index (no longer queried by cron)
DROP INDEX IF EXISTS idx_sys_jobs_export_expires_at;
