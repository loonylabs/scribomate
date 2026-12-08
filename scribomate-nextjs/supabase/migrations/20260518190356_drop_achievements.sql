-- =============================================================================
-- DROP Achievement System (Hard Drop)
-- =============================================================================
-- Removes the gamification system completely:
--   - 2 tables, 6 functions, 2 triggers, 4 RLS policies, 1 realtime publication
--   - Plus orphaned credit-ledger records with source='achievement_reward'
-- Rationale: feature unused (3/5 tracking hooks dead), no end-user data
-- (Prod has test users only).
-- =============================================================================

-- 1. Remove realtime subscription BEFORE dropping the table.
--    Wrapped in DO block to tolerate environments where the publication entry
--    may not exist (e.g. fresh dev DBs that never enabled realtime).
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.user_achievements;
EXCEPTION
  WHEN undefined_object THEN NULL;
  WHEN undefined_table  THEN NULL;
END $$;

-- 2. Drop trigger on user_profiles (the only "external" trigger; the one on
--    user_achievements itself is removed via CASCADE in step 3).
DROP TRIGGER IF EXISTS on_profile_created_init_achievements ON public.user_profiles;

-- 3. Drop tables (CASCADE removes FKs, indexes, RLS policies, the
--    update_user_achievements_timestamp trigger, and all dependent objects).
DROP TABLE IF EXISTS public.user_achievements CASCADE;
DROP TABLE IF EXISTS public.cfg_achievements CASCADE;

-- 4. Drop functions.
DROP FUNCTION IF EXISTS public.update_achievement_progress(uuid, text, integer);
DROP FUNCTION IF EXISTS public.get_user_achievements(uuid);
DROP FUNCTION IF EXISTS public.get_user_achievement_progress(uuid);
DROP FUNCTION IF EXISTS public.initialize_user_achievements();
DROP FUNCTION IF EXISTS public.initialize_achievements_for_user(uuid);
DROP FUNCTION IF EXISTS public.initialize_achievements_for_all_users();

-- 5. Remove orphaned ledger records (achievement-reward credit payouts).
DELETE FROM public.bill_credit_ledger WHERE ledger_type = 'achievement_reward';
