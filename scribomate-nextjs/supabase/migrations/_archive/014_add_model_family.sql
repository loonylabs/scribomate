-- Migration: 014_add_model_family.sql
-- Purpose: Add model_family column to model_costs and usage_logs for model normalization
-- Description:
--   - model_family: Normalized model identifier (e.g., "claude-sonnet-4-5" without version timestamp)
--   - Allows updating concrete model versions without changing family references
--   - Usage logs track both family (for analytics) and concrete version (for accuracy)

-- ============================================================================
-- 1. Add model_family to model_costs
-- ============================================================================

ALTER TABLE public.model_costs
ADD COLUMN IF NOT EXISTS model_family TEXT DEFAULT NULL;

-- Add comment explaining the column
COMMENT ON COLUMN public.model_costs.model_family IS
  'Normalized model identifier without version timestamp (e.g., claude-sonnet-4-5)';

-- ============================================================================
-- 2. Update existing models with model_family values
-- ============================================================================

UPDATE public.model_costs
SET model_family = 'claude-sonnet-4-5'
WHERE model_name LIKE 'claude-sonnet-4-5-%';

UPDATE public.model_costs
SET model_family = 'claude-haiku-4-5'
WHERE model_name LIKE 'claude-haiku-4-5-%';

UPDATE public.model_costs
SET model_family = 'gemini-2.5-pro'
WHERE model_name = 'gemini-2.5-pro';

UPDATE public.model_costs
SET model_family = 'gemini-2.5-flash'
WHERE model_name = 'gemini-2.5-flash';

UPDATE public.model_costs
SET model_family = 'gemini-2.5-flash-lite'
WHERE model_name = 'gemini-2.5-flash-lite';

UPDATE public.model_costs
SET model_family = 'gemini-3-pro'
WHERE model_name LIKE 'gemini-3-pro%';

-- ============================================================================
-- 3. Add model_family to usage_logs
-- ============================================================================

ALTER TABLE public.usage_logs
ADD COLUMN IF NOT EXISTS model_family TEXT DEFAULT NULL;

-- Add comment
COMMENT ON COLUMN public.usage_logs.model_family IS
  'Normalized model family identifier (denormalized from model_costs for query efficiency)';

-- ============================================================================
-- 4. Create index for model_family in usage_logs (for analytics queries)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_usage_logs_model_family
ON public.usage_logs(model_family, timestamp DESC);

-- ============================================================================
-- 5. Verify migration
-- ============================================================================

-- Show all models with their families
SELECT
  model_name,
  model_family,
  provider,
  active
FROM public.model_costs
ORDER BY provider, model_family, model_name;
