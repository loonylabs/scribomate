-- Egress Optimization: Section Stats Function
-- Replaces JavaScript aggregation with database-level aggregation
-- Reduces egress from N rows (all sections) to 1 row per book
-- Created: 2026-01-15 for egress optimization initiative

-- Create function to get aggregated section statistics for multiple books
CREATE OR REPLACE FUNCTION get_book_section_stats(p_book_ids uuid[])
RETURNS TABLE (
  book_id uuid,
  section_count int,
  finalized_count int,
  total_word_count bigint,
  sections_status text
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    bs.book_id,
    COUNT(*)::int AS section_count,
    COUNT(*) FILTER (WHERE bs.status = 'finalized')::int AS finalized_count,
    COALESCE(SUM(bs.word_count), 0)::bigint AS total_word_count,
    CASE
      WHEN COUNT(*) = 0 THEN 'none'
      WHEN COUNT(*) = COUNT(*) FILTER (WHERE bs.status = 'finalized') THEN 'complete'
      ELSE 'in_progress'
    END AS sections_status
  FROM cnt_book_sections bs
  WHERE bs.book_id = ANY(p_book_ids)
  GROUP BY bs.book_id;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_book_section_stats(uuid[]) TO authenticated;

-- Add comment for documentation
COMMENT ON FUNCTION get_book_section_stats(uuid[]) IS
'Egress-optimized function to get section statistics for multiple books in a single query.
Returns aggregated counts instead of raw section rows, reducing data transfer by ~90%.
Created: 2026-01-15 for egress optimization initiative.';
