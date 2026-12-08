-- ============================================================================
-- Migration 016: Achievement System
-- ============================================================================
-- Creates tables and functions for the gamification achievement system
-- Tables: cfg_achievements (definitions), auth_user_achievements (progress)
-- ============================================================================

-- ============================================================================
-- SECTION 1: ACHIEVEMENT DEFINITIONS TABLE (Config)
-- ============================================================================

-- Achievement definitions (seed data - static configuration)
CREATE TABLE IF NOT EXISTS public.cfg_achievements (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('requests', 'sections', 'story_sparks', 'tts', 'whiteboard', 'meta')),
  badge_icon TEXT NOT NULL,
  credit_reward INTEGER NOT NULL DEFAULT 0,
  requirement_type TEXT NOT NULL CHECK (requirement_type IN ('request_count', 'section_count', 'story_spark_count', 'tts_export_count', 'whiteboard_session_count', 'achievement_count')),
  requirement_value INTEGER NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS: Anyone can read achievement definitions (public config)
ALTER TABLE public.cfg_achievements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cfg_achievements_select" ON public.cfg_achievements
  FOR SELECT USING (true);

-- ============================================================================
-- SECTION 2: USER ACHIEVEMENT PROGRESS TABLE
-- ============================================================================

-- User achievement progress (user-specific data)
CREATE TABLE IF NOT EXISTS public.auth_user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES public.cfg_achievements(id) ON DELETE CASCADE,
  progress_current INTEGER NOT NULL DEFAULT 0,
  progress_total INTEGER NOT NULL,
  unlocked_at TIMESTAMPTZ, -- NULL if not unlocked
  reward_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, achievement_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_auth_user_achievements_user_id
  ON public.auth_user_achievements(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_user_achievements_unlocked
  ON public.auth_user_achievements(unlocked_at) WHERE unlocked_at IS NOT NULL;

-- RLS: Users can read own progress
ALTER TABLE public.auth_user_achievements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_user_achievements_select" ON public.auth_user_achievements
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "auth_user_achievements_insert" ON public.auth_user_achievements
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "auth_user_achievements_update" ON public.auth_user_achievements
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);

-- ============================================================================
-- SECTION 3: SEED DATA - 20 ACHIEVEMENTS
-- ============================================================================

INSERT INTO public.cfg_achievements (id, name, description, category, badge_icon, credit_reward, requirement_type, requirement_value, display_order) VALUES
-- Requests (4)
('requests_100', 'Getting Started', 'Complete 100 AI requests', 'requests', '🌱', 1000, 'request_count', 100, 1),
('requests_1000', 'Active User', 'Complete 1,000 AI requests', 'requests', '🔥', 5000, 'request_count', 1000, 2),
('requests_10000', 'Power User', 'Complete 10,000 AI requests', 'requests', '⚡', 25000, 'request_count', 10000, 3),
('requests_100000', 'Legendary', 'Complete 100,000 AI requests', 'requests', '🚀', 100000, 'request_count', 100000, 4),

-- Sections Created (4)
('sections_1', 'First Draft', 'Create your first section draft', 'sections', '📄', 100, 'section_count', 1, 1),
('sections_10', 'Chapter Master', 'Create 10 section drafts', 'sections', '📚', 1000, 'section_count', 10, 2),
('sections_50', 'Novelist', 'Create 50 section drafts', 'sections', '🖊️', 5000, 'section_count', 50, 3),
('sections_100', 'Epic Writer', 'Create 100 section drafts', 'sections', '📖', 10000, 'section_count', 100, 4),

-- Story Sparks (3)
('sparks_1', 'First Spark', 'Complete your first Story Spark', 'story_sparks', '✨', 50, 'story_spark_count', 1, 1),
('sparks_10', 'Idea Machine', 'Complete 10 Story Sparks', 'story_sparks', '💡', 500, 'story_spark_count', 10, 2),
('sparks_50', 'Creative Genius', 'Complete 50 Story Sparks', 'story_sparks', '🌟', 2500, 'story_spark_count', 50, 3),

-- TTS Exports (3)
('tts_1', 'First Listen', 'Export your first TTS audio', 'tts', '🎧', 100, 'tts_export_count', 1, 1),
('tts_10', 'Narrator', 'Export 10 TTS audios', 'tts', '🎙️', 1000, 'tts_export_count', 10, 2),
('tts_50', 'Producer', 'Export 50 TTS audios', 'tts', '📻', 5000, 'tts_export_count', 50, 3),

-- Whiteboard Sessions (3)
('whiteboard_1', 'First Conversation', 'Complete your first Whiteboard session', 'whiteboard', '💬', 50, 'whiteboard_session_count', 1, 1),
('whiteboard_10', 'Deep Thinker', 'Complete 10 Whiteboard sessions', 'whiteboard', '🧠', 500, 'whiteboard_session_count', 10, 2),
('whiteboard_50', 'Worldbuilder', 'Complete 50 Whiteboard sessions', 'whiteboard', '🎨', 2500, 'whiteboard_session_count', 50, 3),

-- Meta Achievements (3)
('meta_first', 'First Achievement', 'Unlock your first achievement', 'meta', '🎯', 50, 'achievement_count', 1, 1),
('meta_5', 'Achievement Hunter', 'Unlock 5 achievements', 'meta', '🏆', 500, 'achievement_count', 5, 2),
('meta_15', 'Completionist', 'Unlock 15 achievements', 'meta', '💎', 2500, 'achievement_count', 15, 3);

-- ============================================================================
-- SECTION 4: FUNCTION - Initialize achievements for new user
-- ============================================================================

CREATE OR REPLACE FUNCTION public.initialize_user_achievements()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Insert progress rows for all achievements
  INSERT INTO public.auth_user_achievements (user_id, achievement_id, progress_current, progress_total)
  SELECT
    NEW.id,
    a.id,
    0,
    a.requirement_value
  FROM public.cfg_achievements a
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: Create achievements on user profile creation
DROP TRIGGER IF EXISTS on_profile_created_init_achievements ON public.auth_user_profiles;
CREATE TRIGGER on_profile_created_init_achievements
  AFTER INSERT ON public.auth_user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.initialize_user_achievements();

-- ============================================================================
-- SECTION 5: FUNCTION - Update achievement progress
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_achievement_progress(
  p_user_id UUID,
  p_requirement_type TEXT,
  p_increment INTEGER DEFAULT 1
)
RETURNS TABLE(
  achievement_id TEXT,
  achievement_name TEXT,
  badge_icon TEXT,
  newly_unlocked BOOLEAN,
  credit_reward INTEGER
)
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_achievement RECORD;
  v_user_achievement RECORD;
  v_newly_unlocked BOOLEAN;
  v_unlocked_count INTEGER;
BEGIN
  -- Get all achievements of this type that are not yet unlocked
  FOR v_achievement IN
    SELECT a.*, ua.progress_current, ua.unlocked_at
    FROM public.cfg_achievements a
    JOIN public.auth_user_achievements ua ON a.id = ua.achievement_id
    WHERE a.requirement_type = p_requirement_type
      AND ua.user_id = p_user_id
      AND ua.unlocked_at IS NULL
  LOOP
    -- Update progress
    UPDATE public.auth_user_achievements
    SET
      progress_current = LEAST(progress_current + p_increment, progress_total),
      updated_at = NOW()
    WHERE user_id = p_user_id AND achievement_id = v_achievement.id
    RETURNING * INTO v_user_achievement;

    -- Check if newly unlocked
    v_newly_unlocked := v_user_achievement.progress_current >= v_user_achievement.progress_total;

    IF v_newly_unlocked THEN
      -- Mark as unlocked
      UPDATE public.auth_user_achievements
      SET
        unlocked_at = NOW(),
        reward_claimed = TRUE,
        updated_at = NOW()
      WHERE user_id = p_user_id AND achievement_id = v_achievement.id;

      -- Add credit reward using existing function
      IF v_achievement.credit_reward > 0 THEN
        PERFORM public.add_credits_to_user(
          p_user_id,
          v_achievement.credit_reward,
          'achievement_reward',
          NULL,
          jsonb_build_object('achievement_id', v_achievement.id, 'achievement_name', v_achievement.name)
        );
      END IF;

      -- Return this unlocked achievement
      RETURN QUERY SELECT
        v_achievement.id,
        v_achievement.name,
        v_achievement.badge_icon,
        TRUE,
        v_achievement.credit_reward;

      -- Update meta achievement progress (achievement_count)
      IF p_requirement_type != 'achievement_count' THEN
        -- Count total unlocked achievements for this user
        SELECT COUNT(*) INTO v_unlocked_count
        FROM public.auth_user_achievements
        WHERE user_id = p_user_id AND unlocked_at IS NOT NULL;

        -- Update achievement_count type achievements
        UPDATE public.auth_user_achievements ua
        SET
          progress_current = v_unlocked_count,
          updated_at = NOW()
        FROM public.cfg_achievements a
        WHERE ua.achievement_id = a.id
          AND ua.user_id = p_user_id
          AND a.requirement_type = 'achievement_count'
          AND ua.unlocked_at IS NULL;

        -- Check for newly unlocked meta achievements
        FOR v_achievement IN
          SELECT a.*, ua.progress_current as new_progress
          FROM public.cfg_achievements a
          JOIN public.auth_user_achievements ua ON a.id = ua.achievement_id
          WHERE a.requirement_type = 'achievement_count'
            AND ua.user_id = p_user_id
            AND ua.unlocked_at IS NULL
            AND ua.progress_current >= a.requirement_value
        LOOP
          -- Mark meta achievement as unlocked
          UPDATE public.auth_user_achievements
          SET
            unlocked_at = NOW(),
            reward_claimed = TRUE,
            updated_at = NOW()
          WHERE user_id = p_user_id AND achievement_id = v_achievement.id;

          -- Add credit reward for meta achievement
          IF v_achievement.credit_reward > 0 THEN
            PERFORM public.add_credits_to_user(
              p_user_id,
              v_achievement.credit_reward,
              'achievement_reward',
              NULL,
              jsonb_build_object('achievement_id', v_achievement.id, 'achievement_name', v_achievement.name)
            );
          END IF;

          -- Return meta achievement unlock
          RETURN QUERY SELECT
            v_achievement.id,
            v_achievement.name,
            v_achievement.badge_icon,
            TRUE,
            v_achievement.credit_reward;
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  RETURN;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SECTION 6: FUNCTION - Get user achievements with details
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_user_achievements(p_user_id UUID)
RETURNS TABLE(
  id UUID,
  achievement_id TEXT,
  progress_current INTEGER,
  progress_total INTEGER,
  unlocked_at TIMESTAMPTZ,
  reward_claimed BOOLEAN,
  name TEXT,
  description TEXT,
  category TEXT,
  badge_icon TEXT,
  credit_reward INTEGER,
  requirement_type TEXT,
  display_order INTEGER
)
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    ua.id,
    ua.achievement_id,
    ua.progress_current,
    ua.progress_total,
    ua.unlocked_at,
    ua.reward_claimed,
    a.name,
    a.description,
    a.category,
    a.badge_icon,
    a.credit_reward,
    a.requirement_type,
    a.display_order
  FROM public.auth_user_achievements ua
  JOIN public.cfg_achievements a ON ua.achievement_id = a.id
  WHERE ua.user_id = p_user_id
  ORDER BY a.category, a.display_order;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SECTION 7: HELPER - Initialize achievements for existing user
-- ============================================================================

-- Use this to initialize achievements for a specific existing user
-- Example: SELECT public.initialize_achievements_for_user('user-uuid-here');
CREATE OR REPLACE FUNCTION public.initialize_achievements_for_user(p_user_id UUID)
RETURNS INTEGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  INSERT INTO public.auth_user_achievements (user_id, achievement_id, progress_current, progress_total)
  SELECT
    p_user_id,
    a.id,
    0,
    a.requirement_value
  FROM public.cfg_achievements a
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql;

-- Use this to initialize achievements for ALL existing users who don't have them yet
-- Example: SELECT public.initialize_achievements_for_all_users();
CREATE OR REPLACE FUNCTION public.initialize_achievements_for_all_users()
RETURNS INTEGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
  v_user RECORD;
BEGIN
  FOR v_user IN
    SELECT p.id
    FROM public.auth_user_profiles p
    WHERE NOT EXISTS (
      SELECT 1 FROM public.auth_user_achievements ua WHERE ua.user_id = p.id
    )
  LOOP
    PERFORM public.initialize_achievements_for_user(v_user.id);
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SECTION 8: GRANTS
-- ============================================================================

GRANT SELECT ON public.cfg_achievements TO authenticated;
GRANT SELECT ON public.cfg_achievements TO anon;
GRANT SELECT, INSERT, UPDATE ON public.auth_user_achievements TO authenticated;

-- ============================================================================
-- SECTION 9: TIMESTAMP TRIGGER
-- ============================================================================

DROP TRIGGER IF EXISTS update_auth_user_achievements_timestamp ON public.auth_user_achievements;
CREATE TRIGGER update_auth_user_achievements_timestamp
  BEFORE UPDATE ON public.auth_user_achievements
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- END OF MIGRATION 016
-- ============================================================================
-- Tables created: cfg_achievements, auth_user_achievements
-- Functions created:
--   - initialize_user_achievements (trigger function for new users)
--   - initialize_achievements_for_user (manual init for one user)
--   - initialize_achievements_for_all_users (manual init for all users)
--   - update_achievement_progress (increment progress, handle unlocks)
--   - get_user_achievements (fetch all achievements with progress)
-- Triggers created: on_profile_created_init_achievements, update_auth_user_achievements_timestamp
-- Seed data: 20 achievements across 6 categories
--
-- USAGE FOR EXISTING USERS:
--   -- Initialize for one user:
--   SELECT public.initialize_achievements_for_user('your-user-uuid');
--
--   -- Initialize for ALL existing users:
--   SELECT public.initialize_achievements_for_all_users();
-- ============================================================================
