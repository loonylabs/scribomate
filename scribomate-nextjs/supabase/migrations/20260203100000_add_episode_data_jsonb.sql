-- Add episode_data JSONB column to cnt_series_episodes
-- Follows the same pattern as cnt_series.series_data and cnt_worlds.world_data
-- Initially stores: { bookSummary?: string }
-- Extensible for future episode-level metadata

ALTER TABLE cnt_series_episodes
  ADD COLUMN IF NOT EXISTS episode_data JSONB DEFAULT '{}'::jsonb;

COMMENT ON COLUMN cnt_series_episodes.episode_data IS 'Extensible JSONB for episode metadata (bookSummary, etc.)';
