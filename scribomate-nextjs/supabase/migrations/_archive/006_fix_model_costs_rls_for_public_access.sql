-- Migration: 006_fix_model_costs_rls_for_public_access.sql
-- Purpose: Allow public (anonymous) access to read model costs
-- Date: 2025-11-16
-- Issue: /api/ai/models endpoint is not authenticated, but RLS policy only allowed authenticated users

-- ============================================================================
-- STEP 1: Update RLS policy to allow both authenticated and anonymous users
-- ============================================================================

-- Drop the old policy that only allowed authenticated users
DROP POLICY IF EXISTS "model_costs_read_policy" ON public.model_costs;

-- Create new policy that allows everyone to read active models
-- Model costs are public information and don't contain sensitive data
CREATE POLICY "model_costs_public_read_policy"
  ON public.model_costs
  FOR SELECT
  TO authenticated, anon
  USING (active = true);

-- ============================================================================
-- STEP 2: Verify the policy works
-- ============================================================================

-- Note: This query will only work in authenticated context
-- SELECT COUNT(*) FROM public.model_costs WHERE active = true;
