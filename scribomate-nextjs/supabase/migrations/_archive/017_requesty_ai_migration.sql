-- Migration: 017_requesty_ai_migration.sql
-- Purpose: Migrate from direct Anthropic/Google providers to Requesty.AI unified provider
-- Date: 2025-12-09
-- References:
--   - llm-middleware 2.12.0 (Requesty.AI provider support)
--   - https://requesty.ai (EU-hosted models)

-- ============================================================================
-- Step 0: Update provider constraint to allow 'requesty'
-- ============================================================================

-- Drop old constraint
ALTER TABLE public.model_costs
DROP CONSTRAINT IF EXISTS model_costs_provider_check;

-- Add new constraint with 'requesty' included
ALTER TABLE public.model_costs
ADD CONSTRAINT model_costs_provider_check
CHECK (provider IN ('anthropic', 'google', 'openai', 'ollama', 'requesty'));

-- ============================================================================
-- Step 1: Deactivate old models (preserve for history)
-- ============================================================================

UPDATE public.model_costs
SET active = false, updated_at = NOW()
WHERE model_name IN (
  'claude-sonnet-4-5-20250902',
  'claude-haiku-4-5-20251001',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3-pro-preview'
);

-- ============================================================================
-- Step 2: Insert new requesty.ai models
-- ============================================================================

INSERT INTO public.model_costs (
  model_name,
  provider,
  cost_per_million_input_tokens,
  cost_per_million_output_tokens,
  active,
  description,
  quality_score,
  speed_score,
  cost_score,
  model_family
) VALUES
  -- Claude models via Bedrock
  ('bedrock/claude-sonnet-4-5', 'requesty', 3.00, 15.00, true,
   'Claude 4.5 Sonnet via Bedrock (EU)', 9, 6, 3, 'claude-sonnet-4-5'),
  ('bedrock/claude-haiku-4-5', 'requesty', 1.00, 5.00, true,
   'Claude 4.5 Haiku via Bedrock (EU)', 7, 8, 7, 'claude-haiku-4-5'),

  -- Gemini models via Vertex/Coding
  ('coding/gemini-2.5-pro@europe-central2', 'requesty', 1.25, 10.00, true,
   'Gemini 2.5 Pro via Coding (EU)', 8, 6, 6, 'gemini-2.5-pro'),
  ('coding/gemini-2.5-flash@europe-central2', 'requesty', 0.30, 2.50, true,
   'Gemini 2.5 Flash via Coding (EU)', 5, 9, 9, 'gemini-2.5-flash'),
  ('vertex/gemini-2.5-flash-lite@europe-central2', 'requesty', 0.10, 0.40, true,
   'Gemini 2.5 Flash Lite via Vertex (EU)', 3, 10, 10, 'gemini-2.5-flash-lite'),
  ('vertex/gemini-3-pro-preview', 'requesty', 2.00, 12.00, true,
   'Gemini 3 Pro Preview via Vertex', 9, 6, 5, 'gemini-3-pro'),

  -- ChatGPT models via Azure
  ('azure/gpt-5.1@swedencentral', 'requesty', 1.25, 10.00, true,
   'GPT-5.1 via Azure Sweden (EU)', 9, 7, 6, 'gpt-5.1'),
  ('azure/gpt-5-mini@swedencentral', 'requesty', 0.25, 2.00, true,
   'GPT-5 Mini via Azure Sweden (EU)', 6, 9, 8, 'gpt-5-mini')
ON CONFLICT (model_name) DO UPDATE SET
  cost_per_million_input_tokens = EXCLUDED.cost_per_million_input_tokens,
  cost_per_million_output_tokens = EXCLUDED.cost_per_million_output_tokens,
  active = EXCLUDED.active,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  model_family = EXCLUDED.model_family,
  updated_at = NOW();
