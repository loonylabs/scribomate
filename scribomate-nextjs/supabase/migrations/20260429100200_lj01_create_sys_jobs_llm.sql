-- R42 / lj01 — Create sys_jobs_llm table
--
-- Atomic LLM call jobs. Each row represents exactly one LLM provider call
-- with its result, billing, and lifecycle state. Optionally linked to a
-- parent pipeline via pipeline_id FK. See docs/stories/lj01_db-foundation.md.

CREATE TABLE public.sys_jobs_llm (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id UUID REFERENCES public.cnt_books(id) ON DELETE SET NULL,
  pipeline_id UUID REFERENCES public.sys_jobs_pipeline(id) ON DELETE SET NULL,

  -- UseCase classification
  use_case VARCHAR(100) NOT NULL,
  -- Examples: 'generate-genre', 'generate-section', 'whiteboard-adaptive-message'
  endpoint VARCHAR(255),
  -- Original API path, useful for debugging

  -- Idempotency
  prompt_hash TEXT,
  -- SHA-256 hash of prompt_input (canonicalized JSON). Used for idempotency-guard
  -- to detect duplicate concurrent calls (siehe Story 2 LLMJobOrchestrator).

  -- State
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'completed', 'failed')),

  -- LLM data (filled by worker on completion)
  model VARCHAR(100),
  provider VARCHAR(50),
  input_tokens INT,
  output_tokens INT,
  reasoning_tokens INT,
  cache_read_tokens INT,
  cost_dollars NUMERIC(10, 6),

  -- Input / Output
  prompt_input JSONB NOT NULL,
  result_data JSONB,
  error_message TEXT,

  -- Credits
  credits_reserved INT NOT NULL DEFAULT 0 CHECK (credits_reserved >= 0),
  credits_actual INT,

  -- Module/Action context (for billing UI; mirrors bill_usage_logs.module/action)
  module VARCHAR(100),
  action VARCHAR(100),

  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_sys_jobs_llm_user_id ON public.sys_jobs_llm(user_id);
CREATE INDEX idx_sys_jobs_llm_pipeline_id ON public.sys_jobs_llm(pipeline_id) WHERE pipeline_id IS NOT NULL;
CREATE INDEX idx_sys_jobs_llm_status ON public.sys_jobs_llm(status);
CREATE INDEX idx_sys_jobs_llm_use_case ON public.sys_jobs_llm(use_case);
CREATE INDEX idx_sys_jobs_llm_created_at ON public.sys_jobs_llm(created_at DESC);
CREATE INDEX idx_sys_jobs_llm_user_status_running ON public.sys_jobs_llm(user_id, status)
  WHERE status IN ('pending', 'running');

-- Idempotency-Index — used by Story 2 LLMJobOrchestrator to detect
-- duplicate concurrent calls (same user/use_case/prompt_hash within 60s window).
CREATE INDEX idx_sys_jobs_llm_idempotency
  ON public.sys_jobs_llm(user_id, use_case, prompt_hash, created_at DESC)
  WHERE status IN ('pending', 'running') AND prompt_hash IS NOT NULL;

-- Realtime — Replica Identity FULL so UPDATE events deliver all columns
ALTER TABLE public.sys_jobs_llm REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.sys_jobs_llm;

-- updated_at trigger
CREATE TRIGGER update_sys_jobs_llm_timestamp
  BEFORE UPDATE ON public.sys_jobs_llm
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- RLS — Users can read own jobs only. INSERT/UPDATE is service-role only.
ALTER TABLE public.sys_jobs_llm ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sys_jobs_llm_select_own"
  ON public.sys_jobs_llm FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- Comments
COMMENT ON TABLE public.sys_jobs_llm IS
  'Atomic LLM call jobs. Each row represents exactly one LLM provider call with its result, billing, and lifecycle state. Optionally linked to a parent pipeline via pipeline_id FK.';
COMMENT ON COLUMN public.sys_jobs_llm.prompt_hash IS
  'SHA-256 hash of canonicalized prompt_input. Used for idempotency-guard within a 60s window.';
COMMENT ON COLUMN public.sys_jobs_llm.credits_reserved IS
  'Worst-case credit reservation made before LLM call. Cleared when commit_credits runs.';
COMMENT ON COLUMN public.sys_jobs_llm.credits_actual IS
  'Actual credits deducted after LLM call. Filled by commit_credits.';
