-- =============================================================================
-- Lock down round 2: server-owned tables a browser session could still write
-- =============================================================================
--
-- Follow-up to 20261015120000_lock_down_client_privileges.sql, same day. RLS
-- limited these writes to the user's own rows — and that was the problem: the
-- rows are server state, not the user's content.
--
--   1. bill_usage_logs — INSERT/DELETE on own rows: a user could delete its own
--      billing evidence or write usage of its own choosing. Written only by the
--      server (UsageLoggerService with the service client, account deletion with
--      the admin client, the GDPR cleanup cron).
--   2. user_mira_cards — INSERT/UPDATE/DELETE on own rows: any card at any
--      upgrade level, past rpc_mira_open_daily_pack / _grant_starter_pack /
--      _upgrade_card, which are SECURITY DEFINER and need no table grant.
--   3. sys_jobs_export — the INSERT stays: ExportJobOrchestrator creates jobs
--      with the user session after checking the book belongs to the user. But
--      the policy only checked user_id, so a user could also create
--        - an 'audio-asset-sfx' / 'audio-asset-music' row, which /api/audio-assets
--          lists in every user's music and SFX picker, with any display name;
--        - a COMPLETED 'section-audio' row on someone else's book, which
--          sys_jobs_export_select_public_audio shows to everyone when that book
--          is on a public channel.
--      Now: own books only, and never the shared asset types.
--
-- Allowlist and guards: tests/shared/clientPrivileges.ts (CLIENT_WRITABLE_TABLES,
-- CLIENT_FORBIDDEN_EXPORT_TYPES), tests/security/db-client-privileges.test.ts,
-- tests/unit/supabase/securityDefinerLockdown.test.ts (new write policies).
-- =============================================================================


-- 1. bill_usage_logs ----------------------------------------------------------
DROP POLICY IF EXISTS bill_usage_logs_insert ON public.bill_usage_logs;
DROP POLICY IF EXISTS bill_usage_logs_delete ON public.bill_usage_logs;
REVOKE INSERT, UPDATE, DELETE ON public.bill_usage_logs FROM anon, authenticated;


-- 2. user_mira_cards ----------------------------------------------------------
DROP POLICY IF EXISTS user_mira_cards_insert ON public.user_mira_cards;
DROP POLICY IF EXISTS user_mira_cards_update ON public.user_mira_cards;
DROP POLICY IF EXISTS user_mira_cards_delete ON public.user_mira_cards;
REVOKE INSERT, UPDATE, DELETE ON public.user_mira_cards FROM anon, authenticated;


-- 3. sys_jobs_export ----------------------------------------------------------
DROP POLICY IF EXISTS sys_jobs_export_insert_own ON public.sys_jobs_export;
CREATE POLICY sys_jobs_export_insert_own ON public.sys_jobs_export
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND export_type NOT IN ('audio-asset-sfx', 'audio-asset-music')
    AND (
      book_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.cnt_books b
        WHERE b.id = sys_jobs_export.book_id
          AND b.user_id = (SELECT auth.uid())
      )
    )
  );
