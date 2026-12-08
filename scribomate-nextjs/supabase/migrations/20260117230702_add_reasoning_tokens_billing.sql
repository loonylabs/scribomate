-- Migration: Add reasoning_tokens column to bill_usage_logs
-- Purpose: Track reasoning/thinking tokens separately from output tokens for accurate billing
--
-- Background:
-- - Gemini 2.5+/3+ models return thoughtsTokenCount separately from candidatesTokenCount
-- - Google charges reasoning tokens at the output token price
-- - For billing: total_output_cost = (output_tokens + reasoning_tokens) * output_price
-- - This column enables analytics on reasoning token usage per user/feature

-- 1. Add reasoning_tokens column to bill_usage_logs
ALTER TABLE public.bill_usage_logs
ADD COLUMN IF NOT EXISTS reasoning_tokens INTEGER;

-- Add comment for documentation
COMMENT ON COLUMN public.bill_usage_logs.reasoning_tokens IS
  'Reasoning/thinking tokens (e.g., Gemini thoughtsTokenCount). Billed at output token rate.';

-- 2. Update the log_usage_and_deduct_credits function to accept reasoning_tokens parameter
CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id UUID,
  p_book_id UUID,
  p_operation_type VARCHAR,
  p_model_name VARCHAR,
  p_input_tokens INTEGER,
  p_output_tokens INTEGER,
  p_cost_dollars NUMERIC,
  p_provider VARCHAR DEFAULT 'unknown',
  p_endpoint VARCHAR DEFAULT '/api/unknown',
  p_reasoning_tokens INTEGER DEFAULT NULL
)
RETURNS TABLE(
  usage_log_id UUID,
  success BOOLEAN,
  credits_deducted INTEGER,
  credits_remaining INTEGER,
  error_message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_credits_to_deduct INT;
  v_log_id UUID;
  v_success BOOLEAN;
  v_remaining INT;
  v_message VARCHAR;
  v_ledger_id BIGINT;
BEGIN
  -- Calculate credits from cost (100,000 credits = $1.00)
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);

  -- Deduct credits from user quota
  SELECT d.success, d.credits_remaining, d.message, d.ledger_id
  INTO v_success, v_remaining, v_message, v_ledger_id
  FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type) d;

  -- Insert usage log with reasoning_tokens
  INSERT INTO public.bill_usage_logs (
    user_id, book_id, provider, endpoint, operation_type, model_name,
    input_tokens, output_tokens, reasoning_tokens, cost_dollars, credits_deducted,
    success, error_message, ledger_id
  ) VALUES (
    p_user_id, p_book_id, p_provider, p_endpoint, p_operation_type, p_model_name,
    p_input_tokens, p_output_tokens, p_reasoning_tokens, p_cost_dollars,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    v_success,
    CASE WHEN NOT v_success THEN v_message ELSE NULL END,
    v_ledger_id
  ) RETURNING id INTO v_log_id;

  -- Link ledger entry to usage log
  IF v_ledger_id IS NOT NULL THEN
    UPDATE public.bill_credit_ledger
    SET reference_type = 'usage_log_id', reference_id = v_log_id
    WHERE id = v_ledger_id;
  END IF;

  -- Return result
  RETURN QUERY SELECT
    v_log_id, v_success,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    COALESCE(v_remaining, 0),
    CASE WHEN NOT v_success THEN v_message ELSE NULL END;
END;
$$;

-- Update function owner
ALTER FUNCTION public.log_usage_and_deduct_credits(
  UUID, UUID, VARCHAR, VARCHAR, INTEGER, INTEGER, NUMERIC, VARCHAR, VARCHAR, INTEGER
) OWNER TO postgres;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(
  UUID, UUID, VARCHAR, VARCHAR, INTEGER, INTEGER, NUMERIC, VARCHAR, VARCHAR, INTEGER
) TO authenticated;

-- 3. Update the bill_usage_logs_enriched view to include reasoning_tokens
-- Note: cfg_model_configs was renamed to cfg_models in 20260115083627_rename_tables_domain_refactor.sql
DROP VIEW IF EXISTS public.bill_usage_logs_enriched;

CREATE OR REPLACE VIEW public.bill_usage_logs_enriched WITH (security_invoker = true) AS
SELECT
  l.id,
  l.user_id,
  l.book_id,
  l.provider,
  l.endpoint,
  l.operation_type,
  l.model_name,
  l.input_tokens,
  l.output_tokens,
  l.reasoning_tokens,
  l.cost_dollars,
  l.credits_deducted,
  l.duration_ms,
  l.success,
  l.error_message,
  l.meta,
  l.ledger_id,
  l.created_at,
  -- Get model_family from cfg_models, fallback to operation_type for non-LLM ops
  COALESCE(c.model_family, l.operation_type) AS model_family
FROM public.bill_usage_logs l
LEFT JOIN public.cfg_models c ON l.model_name::text = c.model_name::text;

-- Restore ownership and grants
ALTER VIEW public.bill_usage_logs_enriched OWNER TO postgres;

COMMENT ON VIEW public.bill_usage_logs_enriched IS
  'Enriched usage logs with model_family from cfg_model_configs and reasoning_tokens. Falls back to operation_type for non-LLM operations. RLS inherited from bill_usage_logs.';

GRANT ALL ON TABLE public.bill_usage_logs_enriched TO anon;
GRANT ALL ON TABLE public.bill_usage_logs_enriched TO authenticated;
GRANT ALL ON TABLE public.bill_usage_logs_enriched TO service_role;
