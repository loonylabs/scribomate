-- Migrate series_data.setting → book_data.book.setting for all linked episode books
-- This migration enables episode-specific settings while WorldLore provides cross-episode consistency
--
-- Background:
-- Previously, 'setting' was stored at series level (series_data.setting).
-- With WorldLore feature, setting becomes episode-specific to allow:
-- - Episode 1: Medieval village
-- - Episode 2: Same world, but in the capital city
-- WorldLore provides the consistency layer (rules, places, naming conventions).
--
-- This migration copies existing series_data.setting to each episode's book_data.book.setting
-- ONLY if the book doesn't already have a setting defined (no overwriting).

DO $$
DECLARE
  episode_row RECORD;
  migrated_count INTEGER := 0;
  skipped_count INTEGER := 0;
BEGIN
  RAISE NOTICE 'Starting setting migration from series_data to book_data...';

  FOR episode_row IN
    SELECT
      e.book_id,
      e.episode_number,
      s.title as series_title,
      s.series_data->'setting' as setting
    FROM public.cnt_series_episodes e
    JOIN public.cnt_series s ON s.id = e.series_id
    WHERE e.book_id IS NOT NULL
      AND s.series_data->'setting' IS NOT NULL
      AND s.series_data->'setting' != 'null'::jsonb
  LOOP
    -- Only update if book doesn't already have a setting
    UPDATE public.cnt_books
    SET book_data = jsonb_set(
      COALESCE(book_data, '{}'::jsonb),
      '{book,setting}',
      episode_row.setting,
      true
    )
    WHERE id = episode_row.book_id
      AND (
        book_data IS NULL
        OR book_data->'book' IS NULL
        OR book_data->'book'->'setting' IS NULL
      );

    IF FOUND THEN
      migrated_count := migrated_count + 1;
      RAISE NOTICE 'Migrated setting for episode % of series "%"', episode_row.episode_number, episode_row.series_title;
    ELSE
      skipped_count := skipped_count + 1;
      RAISE NOTICE 'Skipped episode % of series "%" (already has setting)', episode_row.episode_number, episode_row.series_title;
    END IF;
  END LOOP;

  RAISE NOTICE 'Setting migration complete. Migrated: %, Skipped: %', migrated_count, skipped_count;
END $$;

-- Update comment on world_data column to document WorldLore structure
COMMENT ON COLUMN public.cnt_worlds.world_data IS
'WorldLore JSONB: { premise: string, rules: LoreRule[], places: LorePlace[], namingConventions?: { characters?: string, places?: string }, facts: LoreFact[] }';
