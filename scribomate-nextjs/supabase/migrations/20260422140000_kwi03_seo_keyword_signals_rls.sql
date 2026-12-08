-- ============================================================================
-- Migration: KWI03 — Enable authenticated read access to seo_keyword_signals
-- Story: kwi03_plot-dialog-integration
--
-- Purpose:
-- Story 1 (kwi01) created `seo_keyword_signals` with RLS enabled but no
-- policies — only the service role could read. Story 3 introduces the
-- `GET /api/seo/keywords/lookup` endpoint which runs under the user's
-- session, so we need an explicit SELECT policy for the authenticated
-- role.
--
-- Writes remain service-role-only (no INSERT/UPDATE/DELETE policy).
-- Seeding + user-triggered upserts via `/api/seo/keywords/suggest` flow
-- through the admin client, so this is intentional.
--
-- Data is fully anonymous — no user_id column exists on this table.
-- ============================================================================

CREATE POLICY "Authenticated users can read keyword signals"
  ON public.seo_keyword_signals
  FOR SELECT
  TO authenticated
  USING (true);

COMMENT ON POLICY "Authenticated users can read keyword signals" ON public.seo_keyword_signals IS
  'Allow any signed-in user to read aggregated keyword market data. Rows are anonymous (no user_id), so this is safe. Writes remain service-role-only.';
