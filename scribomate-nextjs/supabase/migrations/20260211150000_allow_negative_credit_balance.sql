-- Allow negative credit balance on deduction
--
-- Previously: deduct_user_credits() refused to deduct if credits < cost,
-- returning success=false. This meant the LLM call was already executed
-- (and billed by the provider) but the user was never charged — they could
-- repeat this indefinitely.
--
-- Now: Always deduct, even if the result is negative. The pre-check in
-- withQuotaTracking() (credits_remaining <= 0) will block the NEXT call.
-- This is the "overdraft once, block next" pattern.

CREATE OR REPLACE FUNCTION public.deduct_user_credits(
  p_user_id uuid,
  p_credits_to_deduct integer,
  p_operation_type character varying
)
RETURNS TABLE(success boolean, credits_remaining integer, message character varying, ledger_id bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
  v_period_start DATE;
  v_ledger_id BIGINT;
BEGIN
  SELECT q.credits, q.period_start_date INTO v_current_credits, v_period_start
  FROM public.bill_quota_balances q
  WHERE q.user_id = p_user_id
    AND q.period_start_date <= CURRENT_DATE
    AND q.period_end_date > CURRENT_DATE
  LIMIT 1;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'No active quota found for user'::VARCHAR, NULL::BIGINT;
    RETURN;
  END IF;

  -- Allow negative balance: deduct even if credits < cost.
  -- The server-side pre-check (credits_remaining <= 0) blocks subsequent calls.
  v_new_credits := v_current_credits - p_credits_to_deduct;

  UPDATE public.bill_quota_balances
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id AND period_start_date = v_period_start;

  INSERT INTO public.bill_credit_ledger (
    user_id, ledger_type, amount_change, balance_before, balance_after, reason
  ) VALUES (
    p_user_id, 'deduction', -p_credits_to_deduct, v_current_credits, v_new_credits, p_operation_type
  ) RETURNING id INTO v_ledger_id;

  RETURN QUERY SELECT true, v_new_credits, 'Credits deducted successfully'::VARCHAR, v_ledger_id;
END;
$$;
