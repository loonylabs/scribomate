-- Migration: add_usage_context
-- Adds `module` and `action` columns to bill_usage_logs for fachliche Zuordnung
-- of AI costs (e.g. module="Book Creator", action="Character Create")

-- ============================================================
-- 1. Add columns to bill_usage_logs
-- ============================================================
ALTER TABLE public.bill_usage_logs
  ADD COLUMN IF NOT EXISTS module VARCHAR(100),
  ADD COLUMN IF NOT EXISTS action VARCHAR(100);

-- ============================================================
-- 2. Recreate bill_usage_logs_enriched view (add module, action at end)
--    NOTE: CREATE OR REPLACE VIEW requires existing columns in same positions;
--    new columns must be appended at the end.
-- ============================================================
CREATE OR REPLACE VIEW public.bill_usage_logs_enriched AS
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
    l.cache_read_tokens,
    l.cost_dollars,
    l.credits_deducted,
    l.duration_ms,
    l.success,
    l.error_message,
    l.meta,
    l.ledger_id,
    l.created_at,
    COALESCE(c.model_family, l.operation_type) AS model_family,
    l.module,
    l.action
  FROM bill_usage_logs l
    LEFT JOIN cfg_models c ON l.model_name::text = c.model_name::text;

-- ============================================================
-- 3. Recreate bill_usage_view (add module, action at end)
-- ============================================================
CREATE OR REPLACE VIEW public.bill_usage_view AS
  SELECT
    l.id,
    l.user_id,
    l.book_id,
    l.operation_type,
    l.model_name,
    l.provider,
    l.endpoint,
    l.input_tokens,
    l.output_tokens,
    l.reasoning_tokens,
    l.cache_read_tokens,
    l.cost_dollars,
    l.credits_deducted,
    l.success,
    l.error_message,
    l.created_at,
    l.ledger_id,
    COALESCE(c.model_family, l.operation_type) AS model_family,
    l.module,
    l.action
  FROM bill_usage_logs l
    LEFT JOIN cfg_models c ON l.model_name::text = c.model_name::text;

-- ============================================================
-- 4. Update RPC log_usage_and_deduct_credits (add p_module, p_action)
--    The existing 11-param overload is replaced; old overloads (9, 10 params)
--    remain intact for backward compatibility with any callers that
--    haven't been migrated yet.
-- ============================================================
CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id            UUID,
  p_book_id            UUID,
  p_operation_type     CHARACTER VARYING,
  p_model_name         CHARACTER VARYING,
  p_input_tokens       INTEGER,
  p_output_tokens      INTEGER,
  p_cost_dollars       NUMERIC,
  p_provider           CHARACTER VARYING DEFAULT 'unknown'::character varying,
  p_endpoint           CHARACTER VARYING DEFAULT '/api/unknown'::character varying,
  p_reasoning_tokens   INTEGER           DEFAULT NULL::integer,
  p_cache_read_tokens  INTEGER           DEFAULT NULL::integer,
  p_module             VARCHAR(100)      DEFAULT NULL,
  p_action             VARCHAR(100)      DEFAULT NULL
)
RETURNS TABLE(
  usage_log_id      UUID,
  success           BOOLEAN,
  credits_deducted  INTEGER,
  credits_remaining INTEGER,
  error_message     CHARACTER VARYING
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_credits_to_deduct INT;
  v_log_id            UUID;
  v_success           BOOLEAN;
  v_remaining         INT;
  v_message           VARCHAR;
  v_ledger_id         BIGINT;
BEGIN
  -- Calculate credits from cost (100,000 credits = $1.00)
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);

  -- Deduct credits from user quota
  SELECT d.success, d.credits_remaining, d.message, d.ledger_id
  INTO v_success, v_remaining, v_message, v_ledger_id
  FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type) d;

  -- Insert usage log with all fields including new module + action
  INSERT INTO public.bill_usage_logs (
    user_id, book_id, provider, endpoint, operation_type, model_name,
    input_tokens, output_tokens, reasoning_tokens, cache_read_tokens,
    cost_dollars, credits_deducted, success, error_message, ledger_id,
    module, action
  ) VALUES (
    p_user_id, p_book_id, p_provider, p_endpoint, p_operation_type, p_model_name,
    p_input_tokens, p_output_tokens, p_reasoning_tokens, p_cache_read_tokens,
    p_cost_dollars,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    v_success,
    CASE WHEN NOT v_success THEN v_message ELSE NULL END,
    v_ledger_id,
    p_module,
    p_action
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
$function$;
