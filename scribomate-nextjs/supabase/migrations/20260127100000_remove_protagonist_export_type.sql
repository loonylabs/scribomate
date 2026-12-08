-- Migration: Remove protagonist-image export type
--
-- Part of Image Swap Feature - removes legacy "protagonist" concept.
-- All characters now use unified "character-image" export type.
--
-- Changes:
-- 1. Migrate existing protagonist-image jobs to character-image
-- 2. Update constraint to remove protagonist-image option

-- Step 1: Migrate existing protagonist-image jobs to character-image
-- This preserves historical data by renaming the export type
UPDATE sys_jobs_export
SET export_type = 'character-image'
WHERE export_type = 'protagonist-image';

-- Step 2: Drop the old constraint
ALTER TABLE sys_jobs_export DROP CONSTRAINT IF EXISTS sys_jobs_export_export_type_check;

-- Step 3: Add new constraint without protagonist-image
-- Valid export types: pdf, epub, docx, section-audio, book-audio, section-image, character-image
ALTER TABLE sys_jobs_export ADD CONSTRAINT sys_jobs_export_export_type_check
CHECK (export_type = ANY (ARRAY['pdf', 'epub', 'docx', 'section-audio', 'book-audio', 'section-image', 'character-image']));

-- Verify migration
DO $$
DECLARE
  protagonist_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO protagonist_count
  FROM sys_jobs_export
  WHERE export_type = 'protagonist-image';

  IF protagonist_count > 0 THEN
    RAISE EXCEPTION 'Migration failed: % protagonist-image jobs still exist', protagonist_count;
  END IF;
END $$;
