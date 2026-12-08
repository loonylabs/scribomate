-- Migration: 003_add_quota_enforcement_schema.sql
-- Purpose: Implement quota enforcement system with tiered credits and margins
-- Date: 2025-11-15
--
-- Changes:
-- 1. Enhance tier_configs with pricing & margin system
-- 2. Create model_costs table for per-model pricing
-- 3. Enhance user_quotas with credits tracking
-- 4. Enhance usage_logs with detailed cost & token tracking

-- ============================================================================
-- STEP 1: Enhance tier_configs table
-- ============================================================================

ALTER TABLE public.tier_configs
  ADD COLUMN IF NOT EXISTS monthly_price NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_margin NUMERIC(3,2) DEFAULT 0.20,
  ADD COLUMN IF NOT EXISTS monthly_credits_included INT DEFAULT 0;

-- Set values for existing tiers based on tier_configs
-- PRO: $7/month, 35% margin → 455,000 credits
-- PRO+: $18/month, 30% margin → 1,260,000 credits
UPDATE public.tier_configs
SET
  monthly_price = 7.00,
  profit_margin = 0.35,
  monthly_credits_included = 455000
WHERE tier = 'pro';

UPDATE public.tier_configs
SET
  monthly_price = 18.00,
  profit_margin = 0.30,
  monthly_credits_included = 1260000
WHERE tier = 'pro+';

-- FREE tier: $0, no margin
UPDATE public.tier_configs
SET
  monthly_price = 0.00,
  profit_margin = 0.00,
  monthly_credits_included = 0
WHERE tier = 'free';

-- ============================================================================
-- STEP 2: Create model_costs table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.model_costs (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,

  model_name VARCHAR(255) UNIQUE NOT NULL,
  provider VARCHAR(50) NOT NULL CHECK (provider IN ('anthropic', 'google', 'openai', 'ollama')),

  -- Cost per 1 million tokens
  cost_per_million_input_tokens NUMERIC(10,4) NOT NULL,
  cost_per_million_output_tokens NUMERIC(10,4) NOT NULL,

  -- Status & metadata
  active BOOLEAN DEFAULT true,
  description TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for fast lookup by model name
CREATE INDEX IF NOT EXISTS idx_model_costs_model_name
  ON public.model_costs(model_name)
  WHERE active = true;

-- Create index for provider lookups
CREATE INDEX IF NOT EXISTS idx_model_costs_provider
  ON public.model_costs(provider)
  WHERE active = true;

-- Enable RLS on model_costs
ALTER TABLE public.model_costs ENABLE ROW LEVEL SECURITY;

-- Public read access (costs are not secret)
-- Drop policy if it already exists to avoid conflicts
DROP POLICY IF EXISTS "model_costs_read_policy" ON public.model_costs;

CREATE POLICY "model_costs_read_policy"
  ON public.model_costs
  FOR SELECT
  TO authenticated
  USING (active = true);

-- ============================================================================
-- STEP 3: Enhance user_quotas table
-- ============================================================================

ALTER TABLE public.user_quotas
  ADD COLUMN IF NOT EXISTS credits INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS llm_budget_spent_dollars NUMERIC(15,6) DEFAULT 0;

-- Migrate existing data: convert cents to dollars for llm_budget_spent_dollars
UPDATE public.user_quotas
SET llm_budget_spent_dollars = ROUND(llm_spent_cents::NUMERIC / 100, 6)
WHERE llm_spent_cents > 0 AND llm_budget_spent_dollars = 0;

-- Set initial credits from tier config for existing users
UPDATE public.user_quotas uq
SET credits = tc.monthly_credits_included
FROM public.tier_configs tc
WHERE uq.tier = tc.tier
  AND uq.credits = 0;

-- ============================================================================
-- STEP 4: Enhance usage_logs table
-- ============================================================================

ALTER TABLE public.usage_logs
  ADD COLUMN IF NOT EXISTS model_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS cost_dollars NUMERIC(15,6),
  ADD COLUMN IF NOT EXISTS credits_deducted INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS operation_type VARCHAR(50) DEFAULT 'llm_call';

-- Migrate existing data: convert cost_cents to cost_dollars
UPDATE public.usage_logs
SET cost_dollars = ROUND(cost_cents::NUMERIC / 100, 6)
WHERE cost_cents > 0 AND cost_dollars IS NULL;

-- Set operation_type based on service_type
UPDATE public.usage_logs
SET operation_type = CASE
  WHEN service_type = 'llm' THEN 'llm_call'
  WHEN service_type = 'tts' THEN 'tts'
  ELSE 'other'
END
WHERE operation_type = 'llm_call';

-- Set model_name from model field for LLM operations
UPDATE public.usage_logs
SET model_name = model
WHERE service_type = 'llm' AND model IS NOT NULL AND model_name IS NULL;

-- Migrate cost_cents to credits_deducted (100,000:1 ratio)
UPDATE public.usage_logs
SET credits_deducted = ROUND(cost_cents * 100)
WHERE cost_cents > 0 AND credits_deducted = 0;

-- Add index for faster queries on model_name
CREATE INDEX IF NOT EXISTS idx_usage_logs_model_name
  ON public.usage_logs(model_name, timestamp DESC);

-- Add index for operation_type queries
CREATE INDEX IF NOT EXISTS idx_usage_logs_operation_type
  ON public.usage_logs(operation_type, timestamp DESC);

-- ============================================================================
-- STEP 5: Create helper function for credit deduction
-- ============================================================================

CREATE OR REPLACE FUNCTION public.deduct_user_credits(
  p_user_id UUID,
  p_credits_to_deduct INT,
  p_operation_type VARCHAR
)
RETURNS TABLE (
  success BOOLEAN,
  credits_remaining INT,
  message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_credits INT;
  v_period_start DATE;
BEGIN
  -- Get current quota for user
  SELECT q.credits, q.period_start_date
  INTO v_current_credits, v_period_start
  FROM public.user_quotas q
  WHERE q.user_id = p_user_id
    AND q.period_start_date <= CURRENT_DATE
    AND q.period_end_date > CURRENT_DATE
  LIMIT 1;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'No active quota found for user'::VARCHAR;
    RETURN;
  END IF;

  -- Check if user has sufficient credits
  IF v_current_credits < p_credits_to_deduct THEN
    RETURN QUERY SELECT false, v_current_credits, 'Insufficient credits'::VARCHAR;
    RETURN;
  END IF;

  -- Deduct credits
  UPDATE public.user_quotas
  SET credits = credits - p_credits_to_deduct,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND period_start_date = v_period_start;

  -- Return success with remaining credits
  v_current_credits := v_current_credits - p_credits_to_deduct;
  RETURN QUERY SELECT true, v_current_credits, 'Credits deducted successfully'::VARCHAR;
END;
$$;

-- Grant execution to authenticated users
GRANT EXECUTE ON FUNCTION public.deduct_user_credits(UUID, INT, VARCHAR) TO authenticated;

-- ============================================================================
-- STEP 6: Create helper function to log usage and deduct credits
-- ============================================================================

CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id UUID,
  p_book_id UUID,
  p_operation_type VARCHAR,
  p_model_name VARCHAR,
  p_input_tokens INT,
  p_output_tokens INT,
  p_cost_dollars NUMERIC,
  p_provider VARCHAR DEFAULT 'unknown'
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
GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR) TO authenticated;

-- ============================================================================
-- STEP 7: Refresh materialized view if exists (for analytics)
-- ============================================================================

-- This is a placeholder if you have analytics views that depend on usage_logs
-- REFRESH MATERIALIZED VIEW IF EXISTS public.usage_analytics;

-- ============================================================================
-- STEP 8: Documentation & Migration Notes
-- ============================================================================

-- BACKWARD COMPATIBILITY:
-- - llm_spent_cents in user_quotas: KEPT for legacy support, migrated to llm_budget_spent_dollars
-- - cost_cents in usage_logs: KEPT, migrated to cost_dollars
-- - service_type in usage_logs: KEPT, added operation_type for clarity
--
-- CREDIT CALCULATION:
-- - 100,000 Credits = $1.00
-- - credits_deducted = cost_dollars × 100,000
--
-- TIER MARGINS:
-- - Pro (35%): User gets 65% of payment as credits
-- - Pro+ (30%): User gets 70% of payment as credits
-- - Free: 0 credits
--
-- NEW TABLES:
-- - model_costs: Define pricing per model (Anthropic, Google, OpenAI, Ollama)
--
-- FUNCTIONS:
-- - deduct_user_credits(): Safely deduct credits from user
-- - log_usage_and_deduct_credits(): Log usage AND deduct in one transaction
