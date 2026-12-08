-- Migration 015: Judy Assistant Tables
-- Creates tables for the Judy contextual assistant system
-- Part of Story 1: Judy Foundation + Basic Rules

-- ============================================================================
-- Table: auth_user_judy_interactions
-- Stores the history of Judy tip interactions per user
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.auth_user_judy_interactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  rule_id TEXT NOT NULL,
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dismissed_at TIMESTAMPTZ,
  action_taken TEXT, -- 'cta_clicked', 'dismissed', 'ignored', 'manual_open'
  context JSONB DEFAULT '{}', -- { feature: 'whiteboard', page: '/whiteboard', ... }

  CONSTRAINT fk_judy_interactions_user
    FOREIGN KEY (user_id)
    REFERENCES auth.users(id)
    ON DELETE CASCADE
);

-- Indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_judy_interactions_user_id
  ON public.auth_user_judy_interactions(user_id);
CREATE INDEX IF NOT EXISTS idx_judy_interactions_rule_id
  ON public.auth_user_judy_interactions(rule_id);
CREATE INDEX IF NOT EXISTS idx_judy_interactions_triggered_at
  ON public.auth_user_judy_interactions(triggered_at DESC);

-- RLS Policies
ALTER TABLE public.auth_user_judy_interactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "judy_interactions_select_own"
  ON public.auth_user_judy_interactions
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "judy_interactions_insert_own"
  ON public.auth_user_judy_interactions
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "judy_interactions_update_own"
  ON public.auth_user_judy_interactions
  FOR UPDATE
  USING (auth.uid() = user_id);

-- ============================================================================
-- Table: auth_user_judy_rules_cache
-- Caches rule trigger counts for fast frequency limit checks
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.auth_user_judy_rules_cache (
  user_id UUID NOT NULL,
  rule_id TEXT NOT NULL,
  call_count INTEGER NOT NULL DEFAULT 0,
  last_triggered_at TIMESTAMPTZ,

  PRIMARY KEY (user_id, rule_id),

  CONSTRAINT fk_judy_cache_user
    FOREIGN KEY (user_id)
    REFERENCES auth.users(id)
    ON DELETE CASCADE
);

-- Index for user lookups
CREATE INDEX IF NOT EXISTS idx_judy_cache_user_id
  ON public.auth_user_judy_rules_cache(user_id);

-- RLS Policies
ALTER TABLE public.auth_user_judy_rules_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "judy_cache_select_own"
  ON public.auth_user_judy_rules_cache
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "judy_cache_insert_own"
  ON public.auth_user_judy_rules_cache
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "judy_cache_update_own"
  ON public.auth_user_judy_rules_cache
  FOR UPDATE
  USING (auth.uid() = user_id);

-- ============================================================================
-- Function: increment_judy_cache
-- Upserts a cache entry, incrementing the call count
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_judy_cache(
  p_user_id UUID,
  p_rule_id TEXT
)
RETURNS void AS $$
BEGIN
  INSERT INTO public.auth_user_judy_rules_cache (user_id, rule_id, call_count, last_triggered_at)
  VALUES (p_user_id, p_rule_id, 1, NOW())
  ON CONFLICT (user_id, rule_id)
  DO UPDATE SET
    call_count = public.auth_user_judy_rules_cache.call_count + 1,
    last_triggered_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.increment_judy_cache(UUID, TEXT) TO authenticated;

-- ============================================================================
-- Comments for documentation
-- ============================================================================

COMMENT ON TABLE public.auth_user_judy_interactions IS
  'Stores Judy assistant interaction history per user';

COMMENT ON TABLE public.auth_user_judy_rules_cache IS
  'Caches rule trigger counts for frequency limiting';

COMMENT ON FUNCTION public.increment_judy_cache IS
  'Atomically increments the call count for a Judy rule';
