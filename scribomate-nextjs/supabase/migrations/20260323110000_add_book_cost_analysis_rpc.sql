-- Add RPC for aggregated cost analysis per book
-- Used by /api/books/[bookId]/cost-analysis endpoint

CREATE OR REPLACE FUNCTION public.get_book_cost_analysis(
  p_book_id UUID,
  p_user_id UUID  -- Security: ensures book belongs to user
)
RETURNS TABLE (
  module VARCHAR,
  operation_type VARCHAR,
  total_credits BIGINT,
  total_cost_dollars NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER  -- Runs as postgres owner, bypasses RLS
AS $$
BEGIN
  -- Security Check: Book must belong to the requesting user
  IF NOT EXISTS (
    SELECT 1 FROM cnt_books WHERE id = p_book_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Access denied: book does not belong to user';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(l.module, 'Unknown')::VARCHAR AS module,
    l.operation_type::VARCHAR,
    SUM(l.credits_deducted)::BIGINT AS total_credits,
    SUM(l.cost_dollars) AS total_cost_dollars
  FROM bill_usage_logs l
  WHERE l.book_id = p_book_id
    AND l.success = true
  GROUP BY l.module, l.operation_type
  ORDER BY total_credits DESC;
END;
$$;
