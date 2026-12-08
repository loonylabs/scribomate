-- Migration: 008c_add_endpoint_to_usage_logging.sql
-- Purpose: Add endpoint parameter to log_usage_and_deduct_credits function
-- Date: 2025-11-20
--
-- Problem:
-- - usage_logs table has "endpoint TEXT NOT NULL" column
-- - log_usage_and_deduct_credits() function doesn't set this field
-- - Results in constraint violation when logging usage
--
-- Solution:
-- - Add p_endpoint parameter to log_usage_and_deduct_credits()
-- - Include endpoint in INSERT statement

-- ============================================================================
-- STEP 1: Update log_usage_and_deduct_credits function
-- ============================================================================

-- Drop existing function first (signature changes)
DROP FUNCTION IF EXISTS public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR);

CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id UUID,
  p_book_id UUID,
  p_operation_type VARCHAR,
  p_model_name VARCHAR,
  p_input_tokens INT,
  p_output_tokens INT,
  p_cost_dollars NUMERIC,
  p_provider VARCHAR DEFAULT 'unknown',
  p_endpoint VARCHAR DEFAULT '/api/unknown'  -- NEW: endpoint parameter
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
BEGIN
  -- Calculate credits from dollars (100,000:1 ratio)
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);

  -- Deduct credits
  SELECT deduct_user_credits.success, deduct_user_credits.credits_remaining, deduct_user_credits.message
  INTO v_success, v_remaining, v_message
  FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type);

  -- Log usage regardless of credit deduction success
  INSERT INTO public.usage_logs (
    user_id,
    book_id,
    service_type,
    provider,
    endpoint,           -- NEW: include endpoint
    operation_type,
    model_name,
    input_tokens,
    output_tokens,
    cost_cents,
    cost_dollars,
    credits_deducted,
    success,
    error_message
  ) VALUES (
    p_user_id,
    p_book_id,
    CASE WHEN p_operation_type = 'llm_call' THEN 'llm' ELSE p_operation_type END,
    p_provider,
    p_endpoint,         -- NEW: set endpoint value
    p_operation_type,
    p_model_name,
    p_input_tokens,
    p_output_tokens,
    ROUND(p_cost_dollars * 100),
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

-- Grant execution to authenticated users
GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR) TO authenticated;

-- ============================================================================
-- STEP 2: Documentation
-- ============================================================================

COMMENT ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR) IS
'Logs usage and deducts credits in atomic transaction.
Updated in 008c to include endpoint parameter for usage_logs table constraint.
Parameters:
- p_user_id: User UUID
- p_book_id: Book UUID (optional)
- p_operation_type: Operation type (llm_call, tts, etc.)
- p_model_name: AI model name (optional)
- p_input_tokens: Input token count (optional)
- p_output_tokens: Output token count (optional)
- p_cost_dollars: Cost in dollars (required)
- p_provider: Provider name (default: unknown)
- p_endpoint: API endpoint (default: /api/unknown)';
