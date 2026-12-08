-- Migration: 015_update_log_usage_function_for_model_family.sql
-- Purpose: Update log_usage_and_deduct_credits function to populate model_family
-- Description:
--   - Function now accepts p_model_family parameter
--   - Stores model_family when logging usage
--   - Enables analytics by model family

-- ============================================================================
-- 1. Update log_usage_and_deduct_credits function signature
-- ============================================================================
-- Drop old function
DROP FUNCTION IF EXISTS public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR);

-- Create updated function with model_family parameter
CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id UUID,
  p_book_id UUID,
  p_operation_type VARCHAR,
  p_model_name VARCHAR,
  p_input_tokens INT,
  p_output_tokens INT,
  p_cost_dollars NUMERIC,
  p_provider VARCHAR DEFAULT 'unknown',
  p_endpoint VARCHAR DEFAULT '/api/unknown',
  p_model_family VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  usage_log_id UUID,
  success BOOLEAN,
  credits_deducted INT,
  credits_remaining INT,
  error_message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_credits_to_deduct INT;
  v_log_id UUID;
  v_success BOOLEAN;
  v_remaining INT;
  v_message VARCHAR;
  v_model_family VARCHAR;
BEGIN
  -- Calculate credits from dollars (100,000:1 ratio)
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);

  -- Deduct credits
  SELECT deduct_user_credits.success, deduct_user_credits.credits_remaining, deduct_user_credits.message
  INTO v_success, v_remaining, v_message
  FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type);

  -- Resolve model_family if not provided: lookup from model_costs table
  v_model_family := p_model_family;
  IF v_model_family IS NULL AND p_model_name IS NOT NULL THEN
    SELECT model_family INTO v_model_family
    FROM public.model_costs
    WHERE model_name = p_model_name
    LIMIT 1;
  END IF;

  -- Log usage regardless of credit deduction success
  INSERT INTO public.usage_logs (
    user_id,
    book_id,
    provider,
    endpoint,
    operation_type,
    model_name,
    model_family,
    input_tokens,
    output_tokens,
    cost_dollars,
    credits_deducted,
    success,
    error_message
  ) VALUES (
    p_user_id,
    p_book_id,
    p_provider,
    p_endpoint,
    p_operation_type,
    p_model_name,
    v_model_family,
    p_input_tokens,
    p_output_tokens,
    p_cost_dollars,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    v_success,
    CASE WHEN NOT v_success THEN v_message ELSE NULL END
  ) RETURNING id INTO v_log_id;

  -- Return result
  RETURN QUERY SELECT
    v_log_id,
    v_success,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    COALESCE(v_remaining, 0),
    CASE WHEN NOT v_success THEN v_message ELSE NULL END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR, VARCHAR) TO authenticated;

COMMENT ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR, VARCHAR) IS
'Logs usage and deducts credits in atomic transaction.
Updated in migration 015 to populate model_family column.
model_family is auto-resolved from model_costs if not provided.';

-- ============================================================================
-- 2. Verify migration
-- ============================================================================

-- Show function signature
SELECT
  routine_name,
  routine_type,
  array_agg(parameter_name::text ORDER BY ordinal_position) as parameters
FROM information_schema.routines
LEFT JOIN information_schema.parameters USING (specific_schema, specific_name)
WHERE routine_schema = 'public'
  AND routine_name = 'log_usage_and_deduct_credits'
GROUP BY routine_name, routine_type;
