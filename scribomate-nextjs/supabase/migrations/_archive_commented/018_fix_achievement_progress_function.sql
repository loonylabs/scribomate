-- ============================================================================
-- Migration 018: Fix update_achievement_progress function
-- ============================================================================
-- Fixes ambiguous column reference error in update_achievement_progress
-- The RETURNS TABLE column 'achievement_id' conflicts with table column names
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
    -- Update progress (use table alias to avoid ambiguity)
    UPDATE public.auth_user_achievements ua_update
    SET
      progress_current = LEAST(ua_update.progress_current + p_increment, ua_update.progress_total),
      updated_at = NOW()
    WHERE ua_update.user_id = p_user_id AND ua_update.achievement_id = v_achievement.id
    RETURNING * INTO v_user_achievement;

    -- Check if newly unlocked
    v_newly_unlocked := v_user_achievement.progress_current >= v_user_achievement.progress_total;

    IF v_newly_unlocked THEN
      -- Mark as unlocked
      UPDATE public.auth_user_achievements ua_unlock
      SET
        unlocked_at = NOW(),
        reward_claimed = TRUE,
        updated_at = NOW()
      WHERE ua_unlock.user_id = p_user_id AND ua_unlock.achievement_id = v_achievement.id;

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
        FROM public.auth_user_achievements ua_count
        WHERE ua_count.user_id = p_user_id AND ua_count.unlocked_at IS NOT NULL;

        -- Update achievement_count type achievements
        UPDATE public.auth_user_achievements ua_meta
        SET
          progress_current = v_unlocked_count,
          updated_at = NOW()
        FROM public.cfg_achievements a
        WHERE ua_meta.achievement_id = a.id
          AND ua_meta.user_id = p_user_id
          AND a.requirement_type = 'achievement_count'
          AND ua_meta.unlocked_at IS NULL;

        -- Check for newly unlocked meta achievements
        FOR v_achievement IN
          SELECT a.*, ua_check.progress_current as new_progress
          FROM public.cfg_achievements a
          JOIN public.auth_user_achievements ua_check ON a.id = ua_check.achievement_id
          WHERE a.requirement_type = 'achievement_count'
            AND ua_check.user_id = p_user_id
            AND ua_check.unlocked_at IS NULL
            AND ua_check.progress_current >= a.requirement_value
        LOOP
          -- Mark meta achievement as unlocked
          UPDATE public.auth_user_achievements ua_meta_unlock
          SET
            unlocked_at = NOW(),
            reward_claimed = TRUE,
            updated_at = NOW()
          WHERE ua_meta_unlock.user_id = p_user_id AND ua_meta_unlock.achievement_id = v_achievement.id;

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
-- END OF MIGRATION 018
-- ============================================================================
