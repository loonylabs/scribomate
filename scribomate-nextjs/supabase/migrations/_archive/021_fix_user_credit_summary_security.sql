-- ============================================
-- Migration 021: Fix user_credit_summary Security
-- Change from SECURITY DEFINER to SECURITY INVOKER
-- ============================================

-- Drop existing view
DROP VIEW IF EXISTS public.user_credit_summary CASCADE;

-- Recreate with SECURITY INVOKER (uses caller's permissions)
CREATE VIEW public.user_credit_summary
WITH (security_invoker=true)
AS
SELECT
  up.id as user_id,
  up.tier,
  COALESCE(q.credits, 0) as credits_remaining,
  COUNT(cp.id) FILTER (WHERE cp.payment_status = 'completed') as packages_purchased,
  SUM(cp.credits_purchased) FILTER (WHERE cp.payment_status = 'completed') as total_credits_purchased,
  MAX(cl.created_at) as last_transaction
FROM public.user_profiles up
LEFT JOIN public.user_quotas q ON up.id = q.user_id
LEFT JOIN public.credit_purchases cp ON up.id = cp.user_id
LEFT JOIN public.credit_ledger cl ON up.id = cl.user_id
GROUP BY up.id, up.tier, q.credits;

-- Grant SELECT to authenticated users
GRANT SELECT ON public.user_credit_summary TO authenticated;

-- Comment explaining security model
COMMENT ON VIEW public.user_credit_summary IS
  'SECURITY INVOKER view - uses caller permissions, respects RLS on base tables';
