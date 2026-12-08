-- ========================================
-- Scribomate Database Schema Migration
-- ========================================
-- Version: 001
-- Description: Initial schema for user authentication, book persistence, and quota management
-- Created: 2025-01-10
-- 
-- INSTRUCTIONS:
-- 1. Open your Supabase project dashboard (https://<your-project-ref>.supabase.co)
-- 2. Navigate to SQL Editor
-- 3. Paste this entire file and execute
-- 4. Verify no errors in the output
-- 5. Test RLS policies by attempting cross-user access
--
-- ========================================

-- ========================================
-- 1. TIER CONFIGURATIONS TABLE
-- ========================================
-- Stores pricing tiers and their quotas
CREATE TABLE IF NOT EXISTS public.tier_configs (
  tier TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  
  -- LLM Budget (in cents)
  llm_budget_cents INT NOT NULL,
  
  -- TTS Call Limit (separate counter)
  tts_call_limit INT NOT NULL,
  
  -- Allowed providers (PostgreSQL array)
  allowed_providers TEXT[] NOT NULL DEFAULT ARRAY['ollama']::TEXT[],
  
  -- Pricing (in cents per unit)
  anthropic_input_per_1m_tokens INT NOT NULL DEFAULT 300,  -- $3/M input tokens
  anthropic_output_per_1m_tokens INT NOT NULL DEFAULT 1500, -- $15/M output tokens
  ollama_output_per_1k_tokens INT NOT NULL DEFAULT 10,     -- 0.1 cents per 1k ($0.001)
  tts_per_call_cents INT NOT NULL DEFAULT 3,               -- ~$0.03 per call
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Insert initial tier configurations
INSERT INTO public.tier_configs (
  tier,
  display_name,
  llm_budget_cents,
  tts_call_limit,
  allowed_providers
) VALUES
  ('free', 'Free', 100, 50, ARRAY['ollama']::TEXT[]),
  ('pro', 'Pro', 600, 150, ARRAY['ollama', 'anthropic']::TEXT[]),
  ('pro_plus', 'Pro+', 1500, 400, ARRAY['ollama', 'anthropic']::TEXT[])
ON CONFLICT (tier) DO NOTHING;

-- ========================================
-- 2. USER PROFILES TABLE
-- ========================================
-- Extends Supabase auth.users with app-specific data
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'free' REFERENCES public.tier_configs(tier),
  email TEXT,
  display_name TEXT,
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS: Users can only access their own profile
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_profiles_select_policy ON public.user_profiles;
CREATE POLICY user_profiles_select_policy ON public.user_profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS user_profiles_update_policy ON public.user_profiles;
CREATE POLICY user_profiles_update_policy ON public.user_profiles
  FOR UPDATE USING (auth.uid() = id);

-- Auto-update timestamp on update
CREATE OR REPLACE FUNCTION public.update_user_profiles_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_user_profiles_timestamp ON public.user_profiles;
CREATE TRIGGER update_user_profiles_timestamp
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_user_profiles_updated_at();

-- ========================================
-- 3. BOOKS TABLE
-- ========================================
-- Multiple books per user, one active at a time
CREATE TABLE IF NOT EXISTS public.books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  
  -- Book identity
  title TEXT NOT NULL DEFAULT 'Untitled Book',
  
  -- Complete ScribomateBookData as JSONB
  book_data JSONB NOT NULL DEFAULT '{}'::JSONB,
  
  -- Optional: Persist UI state for recovery
  ui_state JSONB DEFAULT '{}'::JSONB,
  
  -- Status
  is_active BOOLEAN DEFAULT false,
  
  -- Sync metadata
  version INT NOT NULL DEFAULT 1,
  device_id TEXT,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_modified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_books_user_id ON public.books(user_id);
CREATE INDEX IF NOT EXISTS idx_books_user_active ON public.books(user_id, is_active) WHERE is_active = true;

-- Only one active book per user at a time
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_book_per_user 
  ON public.books(user_id) 
  WHERE is_active = true;

-- Auto-update last_modified_at
CREATE OR REPLACE FUNCTION public.update_books_last_modified()
RETURNS TRIGGER AS $$
BEGIN
  NEW.last_modified_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_books_timestamp ON public.books;
CREATE TRIGGER update_books_timestamp
  BEFORE UPDATE ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.update_books_last_modified();

-- RLS: Users can only access their own books
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS books_select_policy ON public.books;
CREATE POLICY books_select_policy ON public.books
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS books_insert_policy ON public.books;
CREATE POLICY books_insert_policy ON public.books
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS books_update_policy ON public.books;
CREATE POLICY books_update_policy ON public.books
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS books_delete_policy ON public.books;
CREATE POLICY books_delete_policy ON public.books
  FOR DELETE USING (auth.uid() = user_id);

-- ========================================
-- 4. USER QUOTAS TABLE
-- ========================================
-- Quota tracking per billing period
CREATE TABLE IF NOT EXISTS public.user_quotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  tier TEXT NOT NULL REFERENCES public.tier_configs(tier),
  
  -- Billing period
  period_start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  period_end_date DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '1 month')::DATE,
  
  -- LLM Budget (in cents)
  llm_budget_cents INT NOT NULL,
  llm_spent_cents INT NOT NULL DEFAULT 0,
  
  -- TTS Call Limit
  tts_call_limit INT NOT NULL,
  tts_calls_used INT NOT NULL DEFAULT 0,
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  UNIQUE(user_id, period_start_date)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_quotas_user_period ON public.user_quotas(user_id, period_start_date);
-- Note: Cannot use CURRENT_DATE in index predicate (not IMMUTABLE)
-- Query filtering by period_end_date will still use the user_period index efficiently
CREATE INDEX IF NOT EXISTS idx_user_quotas_period_end ON public.user_quotas(user_id, period_end_date);

-- RLS: Users can only see their own quotas
ALTER TABLE public.user_quotas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_quotas_select_policy ON public.user_quotas;
CREATE POLICY user_quotas_select_policy ON public.user_quotas
  FOR SELECT USING (auth.uid() = user_id);

-- Updates via SECURITY DEFINER functions only
DROP POLICY IF EXISTS user_quotas_insert_policy ON public.user_quotas;
CREATE POLICY user_quotas_insert_policy ON public.user_quotas
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Auto-update timestamp
CREATE OR REPLACE FUNCTION public.update_user_quotas_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_user_quotas_timestamp ON public.user_quotas;
CREATE TRIGGER update_user_quotas_timestamp
  BEFORE UPDATE ON public.user_quotas
  FOR EACH ROW EXECUTE FUNCTION public.update_user_quotas_updated_at();

-- ========================================
-- 5. USAGE LOGS TABLE
-- ========================================
-- Detailed usage tracking for monitoring and debugging
CREATE TABLE IF NOT EXISTS public.usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  book_id UUID REFERENCES public.books(id) ON DELETE SET NULL,
  
  -- Service identification
  service_type TEXT NOT NULL CHECK (service_type IN ('llm', 'tts')),
  provider TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  
  -- LLM specific metrics
  model TEXT,
  input_tokens INT,
  output_tokens INT,
  
  -- TTS specific metrics
  characters_processed INT,
  
  -- Cost calculation (in cents)
  cost_cents INT NOT NULL DEFAULT 0,
  
  -- Request metadata
  duration_ms INT,
  success BOOLEAN NOT NULL DEFAULT true,
  error_message TEXT,
  meta JSONB DEFAULT '{}'::JSONB,
  
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for analytics and debugging
CREATE INDEX IF NOT EXISTS idx_usage_logs_user_timestamp ON public.usage_logs(user_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_usage_logs_service_type ON public.usage_logs(service_type, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_usage_logs_book_id ON public.usage_logs(book_id) WHERE book_id IS NOT NULL;

-- RLS: Users can only see their own logs
ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS usage_logs_select_policy ON public.usage_logs;
CREATE POLICY usage_logs_select_policy ON public.usage_logs
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS usage_logs_insert_policy ON public.usage_logs;
CREATE POLICY usage_logs_insert_policy ON public.usage_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ========================================
-- 6. TRIGGER FUNCTIONS
-- ========================================

-- Automatically create profile on user registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, tier)
  VALUES (NEW.id, NEW.email, 'free');
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    -- Profile already exists, ignore
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop trigger if exists and recreate
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Automatically create first quota period on profile creation
CREATE OR REPLACE FUNCTION public.handle_new_profile()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tier_config RECORD;
BEGIN
  -- Get tier configuration
  SELECT * INTO tier_config FROM public.tier_configs WHERE tier = NEW.tier;
  
  IF tier_config IS NULL THEN
    RAISE EXCEPTION 'Tier configuration not found for tier: %', NEW.tier;
  END IF;
  
  -- Create initial quota for current month
  INSERT INTO public.user_quotas (
    user_id,
    tier,
    period_start_date,
    period_end_date,
    llm_budget_cents,
    tts_call_limit
  ) VALUES (
    NEW.id,
    NEW.tier,
    CURRENT_DATE,
    (CURRENT_DATE + INTERVAL '1 month')::DATE,
    tier_config.llm_budget_cents,
    tier_config.tts_call_limit
  )
  ON CONFLICT (user_id, period_start_date) DO NOTHING;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop trigger if exists and recreate
DROP TRIGGER IF EXISTS on_profile_created ON public.user_profiles;
CREATE TRIGGER on_profile_created
  AFTER INSERT ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_profile();

-- ========================================
-- 7. HELPER FUNCTIONS FOR QUOTA MANAGEMENT
-- ========================================

-- Get current quota with tier config
CREATE OR REPLACE FUNCTION public.get_current_quota(p_user_id UUID)
RETURNS TABLE (
  quota_id UUID,
  user_id UUID,
  tier TEXT,
  period_start_date DATE,
  period_end_date DATE,
  llm_budget_cents INT,
  llm_spent_cents INT,
  tts_call_limit INT,
  tts_calls_used INT,
  display_name TEXT,
  allowed_providers TEXT[]
)
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    uq.id as quota_id,
    uq.user_id,
    uq.tier,
    uq.period_start_date,
    uq.period_end_date,
    uq.llm_budget_cents,
    uq.llm_spent_cents,
    uq.tts_call_limit,
    uq.tts_calls_used,
    tc.display_name,
    tc.allowed_providers
  FROM public.user_quotas uq
  JOIN public.tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- Increment LLM spend
CREATE OR REPLACE FUNCTION public.increment_llm_spent(
  p_user_id UUID,
  p_amount_cents INT
)
RETURNS VOID
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.user_quotas
  SET llm_spent_cents = llm_spent_cents + p_amount_cents
  WHERE user_id = p_user_id
    AND period_start_date <= CURRENT_DATE
    AND period_end_date > CURRENT_DATE;
    
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active quota found for user: %', p_user_id;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Increment TTS calls
CREATE OR REPLACE FUNCTION public.increment_tts_calls(
  p_user_id UUID,
  p_delta INT DEFAULT 1
)
RETURNS VOID
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.user_quotas
  SET tts_calls_used = tts_calls_used + p_delta
  WHERE user_id = p_user_id
    AND period_start_date <= CURRENT_DATE
    AND period_end_date > CURRENT_DATE;
    
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active quota found for user: %', p_user_id;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- ========================================
-- 8. GRANTS (Ensure RLS works properly)
-- ========================================

-- Grant usage on schema
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Grant access to tables
GRANT SELECT ON public.tier_configs TO anon, authenticated;
GRANT ALL ON public.user_profiles TO authenticated;
GRANT ALL ON public.books TO authenticated;
GRANT SELECT, INSERT ON public.user_quotas TO authenticated;
GRANT SELECT, INSERT ON public.usage_logs TO authenticated;

-- Grant execute on functions
GRANT EXECUTE ON FUNCTION public.get_current_quota(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_llm_spent(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_tts_calls(UUID, INT) TO authenticated;

-- ========================================
-- MIGRATION COMPLETE
-- ========================================
-- 
-- Verify the migration:
-- 1. Check that all tables exist: \dt
-- 2. Check RLS is enabled: SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
-- 3. Test tier configs: SELECT * FROM tier_configs;
-- 4. Create a test user via Supabase Auth and verify profile auto-creation
-- 
-- ========================================
