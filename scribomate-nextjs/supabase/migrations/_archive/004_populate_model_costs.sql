-- Migration: 004_populate_model_costs.sql
-- Purpose: Seed the model_costs table with pricing and quality/speed/cost scores
-- Date: 2025-11-15 (Updated: 2025-11-20 to include Gemini 3 Pro and squash with 005)
-- References:
--   - https://docs.claude.com/en/docs/about-claude/pricing
--   - https://ai.google.dev/gemini-api/docs/pricing

-- ============================================================================
-- Add score columns to model_costs table
-- ============================================================================

ALTER TABLE public.model_costs
  ADD COLUMN IF NOT EXISTS quality_score INT DEFAULT 7 CHECK (quality_score >= 1 AND quality_score <= 10),
  ADD COLUMN IF NOT EXISTS speed_score INT DEFAULT 7 CHECK (speed_score >= 1 AND speed_score <= 10),
  ADD COLUMN IF NOT EXISTS cost_score INT DEFAULT 5 CHECK (cost_score >= 1 AND cost_score <= 10);

-- ============================================================================
-- Scoring System
-- ============================================================================
-- Cost Score: Normalized by cheapest model (Flash Lite: $0.10 input)
--   Formula: 2 + ((Max Cost - Model Cost) / (Max Cost - Min Cost)) * 8
--   Range: 2-10 (2 = most expensive, 10 = cheapest)
--
-- Quality Score: Based on model capabilities and benchmarks
--   Claude Sonnet/Gemini 3 Pro = 9 (highest quality)
--   Gemini Pro/Claude Haiku = 7-8 (good quality)
--   Gemini Flash = 5-6 (decent quality)
--   Gemini Flash Lite = 3 (acceptable quality)
--
-- Speed Score: Relative inference speed
--   Flash Lite = 10 (fastest)
--   Haiku/Flash = 8-9 (fast)
--   Sonnet/Gemini Pro/Gemini Pro 2.5 = 6-7 (moderate)
--
-- ============================================================================
-- Anthropic Claude Models (Currently in use)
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
  cost_score
) VALUES
  (
    'claude-sonnet-4-5-20250902',
    'anthropic',
    3.00,
    15.00,
    true,
    'Claude 4.5 Sonnet - Best for most tasks',
    9,  -- quality_score: Highest quality
    6,  -- speed_score: Moderate speed
    3   -- cost_score: Expensive (3.00 input cost)
  ),
  (
    'claude-haiku-4-5-20251001',
    'anthropic',
    1.00,
    5.00,
    true,
    'Claude 4.5 Haiku - Fast and cost-effective',
    7,  -- quality_score: Good quality
    8,  -- speed_score: Very fast
    7   -- cost_score: Affordable (1.00 input cost)
  )
ON CONFLICT (model_name) DO UPDATE SET
  cost_per_million_input_tokens = EXCLUDED.cost_per_million_input_tokens,
  cost_per_million_output_tokens = EXCLUDED.cost_per_million_output_tokens,
  active = EXCLUDED.active,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  updated_at = NOW();

-- ============================================================================
-- Google Gemini Models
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
  cost_score
) VALUES
  (
    'gemini-2.5-pro',
    'google',
    1.25,
    10.00,
    true,
    'Gemini 2.5 Pro - Most capable model',
    8,  -- quality_score: High quality
    6,  -- speed_score: Moderate speed
    7   -- cost_score: Affordable (1.25 input cost)
  ),
  (
    'gemini-2.5-flash',
    'google',
    0.30,
    2.50,
    true,
    'Gemini 2.5 Flash - Fast and efficient',
    5,  -- quality_score: Decent quality
    9,  -- speed_score: Fast
    9   -- cost_score: Very cheap (0.30 input cost)
  ),
  (
    'gemini-2.5-flash-lite',
    'google',
    0.10,
    0.40,
    true,
    'Gemini 2.5 Flash Lite - Lowest cost option',
    3,  -- quality_score: Acceptable quality
    10, -- speed_score: Fastest
    10  -- cost_score: Cheapest (0.10 input cost)
  ),
  (
    'gemini-3-pro-preview',
    'google',
    2.00,
    12.00,
    true,
    'Gemini 3 Pro (Preview) - Most advanced multimodal model (November 2025)',
    9,  -- quality_score: Highest quality (best performer)
    6,  -- speed_score: Moderate speed
    5   -- cost_score: Expensive but cheaper than Sonnet (2.00 input cost)
  )
ON CONFLICT (model_name) DO UPDATE SET
  cost_per_million_input_tokens = EXCLUDED.cost_per_million_input_tokens,
  cost_per_million_output_tokens = EXCLUDED.cost_per_million_output_tokens,
  active = EXCLUDED.active,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  description = EXCLUDED.description,
  updated_at = NOW();

-- ============================================================================
-- Verify insertion
-- ============================================================================

SELECT
  model_name,
  provider,
  quality_score,
  speed_score,
  cost_score,
  CONCAT('$', cost_per_million_input_tokens::TEXT, '/M input, $', cost_per_million_output_tokens::TEXT, '/M output') AS pricing,
  active
FROM public.model_costs
WHERE active = true
ORDER BY provider, model_name;
