-- Story 9 (R42 lj09) — Cut-over migration for legacy agent pipeline jobs
--
-- When the `useLLMJobsAgentPipeline` flag is flipped on (lj11 cleanup),
-- any `agent-*` jobs still in PENDING / PROCESSING in `sys_jobs_export`
-- are abandoned — the new path uses `sys_jobs_pipeline`. This migration
-- marks them as ERROR with a clear `error_message` so the UI doesn't show
-- forever-spinning rows.
--
-- IMPORTANT: this runs ONCE at the cut-over. After lj11 the legacy code
-- path is gone, so no new agent-* rows should appear in sys_jobs_export.
-- Rerunning is harmless (the WHERE clause filters terminal states out).

UPDATE public.sys_jobs_export
SET
  status = 'ERROR',
  error_message = 'Migrated to sys_jobs_pipeline (R42 / lj09). Please re-trigger the pipeline.',
  completed_at = COALESCE(completed_at, NOW())
WHERE
  status IN ('PENDING', 'PROCESSING')
  AND export_type IN (
    'agent-book-creation',
    'agent-book-pipeline',
    'agent-export-studio-pipeline',
    'agent-timeline-pipeline'
  );

-- Sanity log: how many rows were marked failed.
DO $$
DECLARE
  v_count INT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM public.sys_jobs_export
  WHERE status = 'ERROR'
    AND error_message LIKE 'Migrated to sys_jobs_pipeline%'
    AND completed_at >= NOW() - INTERVAL '5 minutes';
  RAISE NOTICE 'lj09 cut-over: % in-flight agent jobs migrated to ERROR', v_count;
END;
$$;
