-- =============================================================================
-- Lock down what a browser session can do in the database directly
-- =============================================================================
--
-- Found 2026-10-15. RLS was in place on every table and still let through:
--
--   1. Every SECURITY DEFINER function in `public` was executable by `anon` and
--      `authenticated`. Supabase grants EXECUTE on each new function to both, and a
--      definer function runs as its owner, past RLS. `add_credits_to_user` checks
--      no caller: any amount for any user, with nothing but the public anon key.
--      ~50 siblings likewise, among them gdpr_export_user_data(uuid).
--   2. `user_profiles_update` limits the ROW (`id = auth.uid()`), not the COLUMN.
--      A user could set its own `role` to 'admin' — requireAdmin reads exactly
--      that column — approve itself, raise its tier and dust, or redirect the
--      email that order confirmations go to.
--   3. `bill_quota_balances` let a user delete its row and insert one with any
--      credit value.
--   4. `aud_tos_acceptances_insert` was WITH CHECK (true): consent records were
--      forgeable for any user.
--   5. `user_profiles_delete` let a user delete its profile row directly, skipping
--      what /api/users/account/delete enforces (open-refund block, anonymising
--      legal records, revoking the Google token).
--
-- Fail-closed: a browser session keeps only what tests/shared/clientPrivileges.ts
-- lists; everything else is service-role only. The server is unaffected — it uses
-- the service role, which keeps its explicit grants.
--
-- Guards:
--   tests/unit/supabase/securityDefinerLockdown.test.ts  (static, fast lane — new
--     definer functions in later migrations must revoke in the same file)
--   tests/security/db-client-privileges.test.ts         (the attacks, against the DB)
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Functions
-- -----------------------------------------------------------------------------

-- Called with a user session (api/books). As SECURITY DEFINER it returned stats
-- for any book id passed in; as INVOKER, RLS on cnt_book_sections decides — the
-- same visibility the caller has anyway. Must run before the loop below, which
-- would otherwise revoke it from `authenticated`.
ALTER FUNCTION public.get_book_section_stats(uuid[]) SECURITY INVOKER;

-- Every remaining SECURITY DEFINER function becomes service-role only — all
-- overloads, found by catalogue rather than by name so none slips through.
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.proname NOT IN (
        'get_credits_by_book',
        'rpc_mira_grant_starter_pack',
        'rpc_mira_open_daily_pack',
        'rpc_mira_upgrade_card'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
  END LOOP;
END $$;

-- The four the app calls with a user session. Each compares auth.uid() with its
-- p_user_id and raises otherwise; nobody without a login needs them.
REVOKE EXECUTE ON FUNCTION public.get_credits_by_book(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.rpc_mira_grant_starter_pack(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.rpc_mira_open_daily_pack(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.rpc_mira_upgrade_card(uuid, text, smallint) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_credits_by_book(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rpc_mira_grant_starter_pack(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rpc_mira_open_daily_pack(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rpc_mira_upgrade_card(uuid, text, smallint) TO authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 2. user_profiles — the row is yours, but only these columns
-- -----------------------------------------------------------------------------

REVOKE INSERT, UPDATE, DELETE ON public.user_profiles FROM anon, authenticated;

-- Written with a user session today:
--   last_kid_name, last_kid_age          api/mira-cards/kid-info
--   oauth_tokens, oauth_tokens_updated_at api/auth/oauth/sync-tokens
-- updated_at needs no grant: the BEFORE UPDATE trigger sets it.
GRANT UPDATE (last_kid_name, last_kid_age, oauth_tokens, oauth_tokens_updated_at)
  ON public.user_profiles TO authenticated;

DROP POLICY IF EXISTS user_profiles_delete ON public.user_profiles;


-- -----------------------------------------------------------------------------
-- 3. bill_quota_balances — read your balance, never write it
-- -----------------------------------------------------------------------------
-- Rows are created by the handle_new_profile trigger and changed only through
-- service-role RPCs (purchase, reservation, commit, refund).

DROP POLICY IF EXISTS bill_quota_balances_insert ON public.bill_quota_balances;
DROP POLICY IF EXISTS bill_quota_balances_delete ON public.bill_quota_balances;
REVOKE INSERT, UPDATE, DELETE ON public.bill_quota_balances FROM anon, authenticated;


-- -----------------------------------------------------------------------------
-- 4. aud_tos_acceptances — written by the server only
-- -----------------------------------------------------------------------------
-- Acceptances go through api/compliance/tos/accept → record_tos_acceptance with
-- the service role. A client-side insert was never needed.

DROP POLICY IF EXISTS aud_tos_acceptances_insert ON public.aud_tos_acceptances;
REVOKE INSERT, UPDATE, DELETE ON public.aud_tos_acceptances FROM anon, authenticated;
