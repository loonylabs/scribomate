-- R42 / lj01 — Add reserved_credits column to bill_quota_balances
--
-- Internal credit reservations for in-flight jobs (sys_jobs_llm + sys_jobs_pipeline).
-- NOT shown to users — only used to compute available = credits - reserved_credits.
-- See docs/stories/lj01_db-foundation.md for context.

ALTER TABLE public.bill_quota_balances
  ADD COLUMN IF NOT EXISTS reserved_credits INT NOT NULL DEFAULT 0
  CHECK (reserved_credits >= 0);

COMMENT ON COLUMN public.bill_quota_balances.reserved_credits IS
  'Internal credit reservations for in-flight jobs (sys_jobs_llm + sys_jobs_pipeline). NOT shown to users — only used to compute available = credits - reserved_credits.';
