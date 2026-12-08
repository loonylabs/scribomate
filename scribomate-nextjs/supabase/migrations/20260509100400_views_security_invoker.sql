-- =============================================================================
-- Migration: Restore `security_invoker = true` on three views
-- =============================================================================
-- The 20260509100000 tier-and-display refactor recreated these views with a
-- bare `CREATE VIEW`, which made them run with the owner's (`postgres`) rights
-- and silently bypassed the RLS policies on the underlying tables. Pre-refactor
-- they all had `WITH (security_invoker = true)` (e.g. seen in 20260115083627,
-- 20260115145000, 20260117230702, 20260127180000, 20260211180000).
--
-- This migration restores the invoker-rights mode. The migration is idempotent:
-- ALTER VIEW ... SET (security_invoker = true) is a no-op when the option is
-- already set. The companion fix in 20260509100000 also got the WITH clause,
-- so a fresh `db reset` produces the correct state without this follow-up.
-- =============================================================================

ALTER VIEW public.bill_usage_view          SET (security_invoker = true);
ALTER VIEW public.bill_usage_logs_enriched SET (security_invoker = true);
ALTER VIEW public.cfg_models_view          SET (security_invoker = true);
