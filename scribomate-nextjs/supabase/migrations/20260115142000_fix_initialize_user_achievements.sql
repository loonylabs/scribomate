-- ============================================================================
-- Migration: Fix initialize_user_achievements function
-- ============================================================================
-- The function was using a non-existent column "progress" instead of
-- "progress_current", and was missing the required "progress_total" column.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.initialize_user_achievements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Initialize all achievements for the new user
  -- progress_current starts at 0, progress_total comes from cfg_achievements.requirement_value
  INSERT INTO public.user_achievements (user_id, achievement_id, progress_current, progress_total, created_at, updated_at)
  SELECT NEW.id, ca.id, 0, ca.requirement_value, NOW(), NOW()
  FROM public.cfg_achievements ca
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.initialize_user_achievements() IS
'Trigger function called after INSERT on user_profiles. Initializes all achievements for the new user with progress_current=0.';
