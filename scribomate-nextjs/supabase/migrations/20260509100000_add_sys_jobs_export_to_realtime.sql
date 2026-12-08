-- Add sys_jobs_export to the supabase_realtime publication so the frontend
-- can subscribe to PROCESSING/COMPLETED status updates for export-job
-- pipeline-children.
--
-- Without this, `usePipelineJob`'s sys_jobs_export channel never receives
-- INSERT/UPDATE events — the Lite-pipeline UI shows pending placeholders for
-- character-images and section-images forever, even though the workers
-- complete successfully on the server.
--
-- sys_jobs_pipeline + sys_jobs_llm were added to the publication when those
-- tables shipped; sys_jobs_export was historically frontend-only triggered
-- (not pipeline-children) so it never needed Realtime. This is the missing
-- piece for the new TTI-pipeline-children pattern (Phase A of the
-- illustrated-book-lite work).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'sys_jobs_export'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sys_jobs_export;
  END IF;
END
$$;
