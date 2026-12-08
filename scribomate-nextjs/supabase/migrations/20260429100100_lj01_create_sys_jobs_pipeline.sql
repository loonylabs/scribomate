-- R42 / lj01 — Create sys_jobs_pipeline table
--
-- Multi-step orchestration jobs (Whiteboard Auto-Pilot, Story Spark).
-- Each row tracks high-level pipeline state. Internal LLM calls are stored
-- as sys_jobs_llm rows with pipeline_id FK. See docs/stories/lj01_db-foundation.md.

CREATE TABLE public.sys_jobs_pipeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id UUID REFERENCES public.cnt_books(id) ON DELETE SET NULL,

  -- Pipeline classification
  kind VARCHAR(50) NOT NULL,
  -- Examples: 'whiteboard-full', 'whiteboard-story-only', 'story-spark'

  -- State
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  current_phase VARCHAR(50),
  sub_phase VARCHAR(100),
  progress_percent INT DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),

  -- Input
  input_config JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- Output / Result
  result_summary JSONB,
  error_message TEXT,
  warnings JSONB DEFAULT '[]'::jsonb,

  -- Credits
  credits_reserved INT NOT NULL DEFAULT 0 CHECK (credits_reserved >= 0),
  credits_actual INT,

  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_sys_jobs_pipeline_user_id ON public.sys_jobs_pipeline(user_id);
CREATE INDEX idx_sys_jobs_pipeline_status ON public.sys_jobs_pipeline(status);
CREATE INDEX idx_sys_jobs_pipeline_created_at ON public.sys_jobs_pipeline(created_at DESC);
CREATE INDEX idx_sys_jobs_pipeline_user_status_running ON public.sys_jobs_pipeline(user_id, status)
  WHERE status IN ('pending', 'running');

-- Realtime — Replica Identity FULL so UPDATE events deliver all columns
ALTER TABLE public.sys_jobs_pipeline REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.sys_jobs_pipeline;

-- updated_at trigger (existing function, used elsewhere)
CREATE TRIGGER update_sys_jobs_pipeline_timestamp
  BEFORE UPDATE ON public.sys_jobs_pipeline
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- RLS — Users can read own jobs only. INSERT/UPDATE is service-role only.
ALTER TABLE public.sys_jobs_pipeline ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sys_jobs_pipeline_select_own"
  ON public.sys_jobs_pipeline FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- Comments
COMMENT ON TABLE public.sys_jobs_pipeline IS
  'Multi-step orchestration jobs (Whiteboard Auto-Pilot, Story Spark). Each row tracks high-level pipeline state. Internal LLM calls are stored as sys_jobs_llm with pipeline_id FK.';
COMMENT ON COLUMN public.sys_jobs_pipeline.kind IS
  'Pipeline classification: whiteboard-full, whiteboard-story-only, story-spark, etc.';
COMMENT ON COLUMN public.sys_jobs_pipeline.credits_reserved IS
  'Worst-case credit reservation for the entire pipeline. Decremented when child LLM jobs commit. Refunded at pipeline end.';
COMMENT ON COLUMN public.sys_jobs_pipeline.credits_actual IS
  'Actual credits committed across all child LLM jobs. Filled when pipeline completes.';
