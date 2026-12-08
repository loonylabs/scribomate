-- ============================================================================
-- Migration 019: Enable Realtime for Achievement Unlocks
-- ============================================================================
-- Adds auth_user_achievements to Supabase Realtime publication
-- Required for client-side toast notifications on server-side achievement unlocks
-- (e.g., TTS exports, section creation, AI requests)
-- ============================================================================

-- Add table to Realtime publication
-- This enables postgres_changes events for the AchievementContext subscription
ALTER PUBLICATION supabase_realtime ADD TABLE auth_user_achievements;

-- Note: The client subscribes to UPDATE events with filter: user_id=eq.{userId}
-- When unlocked_at transitions from NULL to a timestamp, a toast is shown
