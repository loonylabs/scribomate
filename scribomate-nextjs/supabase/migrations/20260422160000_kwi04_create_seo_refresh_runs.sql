-- ============================================================================
-- Migration: KWI04 — Create seo_refresh_runs
-- Story: kwi04_background-cron
--
-- Purpose:
-- Monitoring log for cron-driven refreshes of `seo_keyword_signals`.
-- One row per refresh batch. Tracks when the run started/ended, how
-- many keywords were processed vs failed, the trigger type (cron vs
-- manual), and a compact error summary for debugging.
--
-- No user data — runs are system-wide and anonymous. Access is
-- service-role only (RLS enabled without policies), which keeps the
-- row visible to admin scripts / server code via getAdminClient()
-- while blocking any direct client access.
--
-- Idempotent: re-runs are no-ops thanks to IF NOT EXISTS.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.seo_refresh_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,

  total_processed INTEGER NOT NULL DEFAULT 0,
  total_failed INTEGER NOT NULL DEFAULT 0,

  trigger TEXT NOT NULL CHECK (trigger IN ('cron', 'manual')),
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'success', 'partial', 'failed')),

  -- Compact error payload — first N failure records as `{errors: [{keyword, language, error}, ...]}`.
  error_summary JSONB
);

-- Cron uses this index to find the most recent runs + stuck 'running' ones.
CREATE INDEX IF NOT EXISTS idx_seo_refresh_runs_started
  ON public.seo_refresh_runs (started_at DESC);

-- Separate index for the concurrency-guard query (cheap equality filter).
CREATE INDEX IF NOT EXISTS idx_seo_refresh_runs_status
  ON public.seo_refresh_runs (status, started_at DESC)
  WHERE status = 'running';

COMMENT ON TABLE public.seo_refresh_runs IS
  'Monitoring log for seo_keyword_signals refresh batches. No user data. Access service-role only.';

COMMENT ON COLUMN public.seo_refresh_runs.trigger IS
  '"cron" for scheduled invocations, "manual" for admin-triggered runs.';

COMMENT ON COLUMN public.seo_refresh_runs.status IS
  '"running" while in progress, "success" when all keywords processed without errors, "partial" when some failed but the batch ran to completion, "failed" when zero keywords got processed.';

COMMENT ON COLUMN public.seo_refresh_runs.error_summary IS
  'JSON object of shape {"errors": [{"keyword": "...", "language": "de", "error": "..."}]} — capped at 50 entries per run to keep the row small.';

-- Enable RLS; no policies = no direct client access. Writes + reads go through
-- getAdminClient() which bypasses RLS via the service role.
ALTER TABLE public.seo_refresh_runs ENABLE ROW LEVEL SECURITY;
