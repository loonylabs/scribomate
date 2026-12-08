-- Add RPC for aggregated credits per book
-- Used by /api/usage/credits/by-book endpoint
--
-- Replaces the previous client-side aggregation that ran into Supabase's
-- 1000-row default limit on `.select()` once a user accumulated more than
-- 1000 usage logs (Power-User regression: bug surfaced at ~20 books with
-- ~25 LLM calls each). The route used to fetch raw logs and reduce them
-- in JavaScript; with > 1000 rows it silently truncated and showed zero
-- credits for whichever books fell outside the (unordered) window.
--
-- This RPC mirrors the pattern of `get_book_cost_analysis` — Postgres
-- aggregates server-side via the existing `idx_bill_usage_logs_book_id`
-- partial index and returns one row per book.

CREATE OR REPLACE FUNCTION public.get_credits_by_book(
  p_user_id UUID
)
RETURNS TABLE (
  book_id UUID,
  total_credits BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Security: caller's auth identity must match the requested user_id
  IF auth.uid() IS NULL OR auth.uid() != p_user_id THEN
    RAISE EXCEPTION 'Access denied: caller does not match user_id';
  END IF;

  RETURN QUERY
  SELECT
    l.book_id,
    SUM(l.credits_deducted)::BIGINT AS total_credits
  FROM bill_usage_logs l
  WHERE l.user_id = p_user_id
    AND l.book_id IS NOT NULL
    AND l.success = true
  GROUP BY l.book_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_credits_by_book(UUID) TO authenticated;
