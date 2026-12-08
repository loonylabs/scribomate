-- ============================================================
-- Fix: billing views security hardening
--
-- Problem: bill_usage_logs_enriched and bill_usage_view were
-- recreated in later migrations WITHOUT security_invoker=true,
-- falling back to SECURITY DEFINER (runs as postgres, bypasses
-- RLS). Combined with GRANT ALL TO anon/authenticated, this
-- means any user could query all billing data via REST API.
--
-- Fix:
-- 1. Set security_invoker=true on both views → RLS on
--    bill_usage_logs applies (user_id = auth.uid())
-- 2. Revoke all grants from anon (billing data, never public)
-- 3. Revoke direct access from authenticated (app uses
--    service_role/adminClient only; defense in depth)
-- 4. Keep service_role access for adminClient queries
-- ============================================================

-- 1. Enable security_invoker so RLS is respected
ALTER VIEW public.bill_usage_logs_enriched SET (security_invoker = true);
ALTER VIEW public.bill_usage_view SET (security_invoker = true);

-- 2. Revoke all access from anon (billing data must never be public)
REVOKE ALL ON public.bill_usage_logs_enriched FROM anon;
REVOKE ALL ON public.bill_usage_view FROM anon;

-- 3. Revoke direct access from authenticated (app uses adminClient only)
REVOKE ALL ON public.bill_usage_logs_enriched FROM authenticated;
REVOKE ALL ON public.bill_usage_view FROM authenticated;

-- 4. Ensure service_role retains full access
GRANT ALL ON public.bill_usage_logs_enriched TO service_role;
GRANT ALL ON public.bill_usage_view TO service_role;

-- Update comments to reflect current security model
COMMENT ON VIEW public.bill_usage_logs_enriched IS
  'Enriched usage logs with model_family from cfg_models. SECURITY INVOKER — respects RLS on bill_usage_logs (user_id = auth.uid()). Access: service_role only (app uses adminClient).';

COMMENT ON VIEW public.bill_usage_view IS
  'Usage logs with model_family join. SECURITY INVOKER — respects RLS on bill_usage_logs (user_id = auth.uid()). Access: service_role only (app uses adminClient).';
