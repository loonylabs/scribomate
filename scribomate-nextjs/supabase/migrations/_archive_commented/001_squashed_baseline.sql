-- ============================================================================
-- SQUASHED MIGRATION: Scribomate Database Schema
-- Version: 1.0.0 (Squashed from 21 migrations)
-- Date: 2025-12-19
--
-- This migration creates the complete database schema with:
-- - Domain-based table prefixes (auth_, bill_, cnt_, sess_, cfg_, audit_)
-- - New session tables (sess_whiteboard, sess_ai_assistant)
-- - Data retention
-- - Unified credits system
-- ============================================================================

-- ============================================================================
-- SECTION 1: CONFIG DOMAIN (cfg_*)
-- These tables have no dependencies and must be created first
-- ============================================================================

-- 1.1 cfg_model_configs (formerly model_costs)
-- Contains model pricing, quality scores, and configuration
CREATE TABLE IF NOT EXISTS public.cfg_model_configs (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  model_name VARCHAR(255) UNIQUE NOT NULL,
  provider VARCHAR(50) NOT NULL CHECK (provider IN ('anthropic', 'google', 'openai', 'ollama', 'requesty')),

  -- Cost per 1 million tokens
  cost_per_million_input_tokens NUMERIC(10,4) NOT NULL,
  cost_per_million_output_tokens NUMERIC(10,4) NOT NULL,

  -- Status & metadata
  active BOOLEAN DEFAULT true,
  description TEXT,

  -- Quality/Speed/Cost scores (1-10)
  quality_score INT DEFAULT 5 CHECK (quality_score >= 1 AND quality_score <= 10),
  speed_score INT DEFAULT 5 CHECK (speed_score >= 1 AND speed_score <= 10),
  cost_score INT DEFAULT 5 CHECK (cost_score >= 1 AND cost_score <= 10),

  -- Model family for grouping
  model_family VARCHAR(100),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cfg_model_configs_model_name
  ON public.cfg_model_configs(model_name) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_cfg_model_configs_provider
  ON public.cfg_model_configs(provider) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_cfg_model_configs_family
  ON public.cfg_model_configs(model_family) WHERE active = true;

ALTER TABLE public.cfg_model_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cfg_model_configs_public_read" ON public.cfg_model_configs
  FOR SELECT TO anon, authenticated USING (active = true);

-- ============================================================================
-- SECTION 2: BILLING DOMAIN (bill_*)
-- ============================================================================

-- 2.1 bill_tier_configs (formerly tier_configs)
CREATE TABLE IF NOT EXISTS public.bill_tier_configs (
  tier TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,

  -- Pricing
  monthly_price NUMERIC(10,2) DEFAULT 0,
  profit_margin NUMERIC(3,2) DEFAULT 0.00,
  monthly_credits_included INT DEFAULT 0,

  -- Allowed providers
  allowed_providers TEXT[] NOT NULL DEFAULT ARRAY['ollama']::TEXT[],

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.bill_tier_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_tier_configs_public_read" ON public.bill_tier_configs
  FOR SELECT TO anon, authenticated USING (true);

-- ============================================================================
-- SECTION 3: AUTH DOMAIN (auth_*)
-- ============================================================================

-- 3.1 auth_user_profiles (formerly user_profiles)
CREATE TABLE IF NOT EXISTS public.auth_user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'registered' REFERENCES public.bill_tier_configs(tier),
  email TEXT,
  display_name TEXT,
  avatar_url TEXT,

  -- GDPR: Soft delete marker
  deleted_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_user_profiles_deleted_at
  ON public.auth_user_profiles(deleted_at);

ALTER TABLE public.auth_user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_user_profiles_select" ON public.auth_user_profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "auth_user_profiles_update" ON public.auth_user_profiles
  FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "auth_user_profiles_delete" ON public.auth_user_profiles
  FOR DELETE USING (auth.uid() = id);

-- 3.2 auth_user_preferences (formerly user_preferences)
CREATE TABLE IF NOT EXISTS public.auth_user_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  preference_type TEXT NOT NULL,
  preference_key TEXT NOT NULL,
  preference_value TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, preference_type, preference_key)
);

CREATE INDEX IF NOT EXISTS idx_auth_user_preferences_user_type
  ON public.auth_user_preferences(user_id, preference_type);

ALTER TABLE public.auth_user_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_user_preferences_select" ON public.auth_user_preferences
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "auth_user_preferences_insert" ON public.auth_user_preferences
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "auth_user_preferences_update" ON public.auth_user_preferences
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "auth_user_preferences_delete" ON public.auth_user_preferences
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================================================
-- SECTION 4: BILLING DOMAIN - User Tables (bill_*)
-- These depend on auth_user_profiles
-- ============================================================================

-- 4.1 bill_user_quotas (formerly user_quotas)
CREATE TABLE IF NOT EXISTS public.bill_user_quotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,
  tier TEXT NOT NULL REFERENCES public.bill_tier_configs(tier),

  -- Billing period
  period_start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  period_end_date DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '1 month')::DATE,

  -- Unified credits
  credits INT DEFAULT 0,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(user_id, period_start_date)
);

CREATE INDEX IF NOT EXISTS idx_bill_user_quotas_user_period
  ON public.bill_user_quotas(user_id, period_start_date);
CREATE INDEX IF NOT EXISTS idx_bill_user_quotas_period_end
  ON public.bill_user_quotas(user_id, period_end_date);

ALTER TABLE public.bill_user_quotas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_user_quotas_select" ON public.bill_user_quotas
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "bill_user_quotas_insert" ON public.bill_user_quotas
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "bill_user_quotas_delete" ON public.bill_user_quotas
  FOR DELETE USING (auth.uid() = user_id);

-- 4.2 bill_subscription_history (formerly subscription_history)
CREATE TABLE IF NOT EXISTS public.bill_subscription_history (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  user_id UUID REFERENCES public.auth_user_profiles(id) ON DELETE SET NULL,

  previous_tier VARCHAR(50),
  new_tier VARCHAR(50) NOT NULL,
  credits_added INT DEFAULT 0,

  upgrade_reason VARCHAR(255),
  payment_reference VARCHAR(255),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bill_subscription_history_user_id
  ON public.bill_subscription_history(user_id);
CREATE INDEX IF NOT EXISTS idx_bill_subscription_history_created_at
  ON public.bill_subscription_history(created_at DESC);

ALTER TABLE public.bill_subscription_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_subscription_history_select" ON public.bill_subscription_history
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "bill_subscription_history_delete" ON public.bill_subscription_history
  FOR DELETE USING (auth.uid() = user_id);

-- 4.3 bill_credit_ledger (formerly credit_ledger)
CREATE TABLE IF NOT EXISTS public.bill_credit_ledger (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  user_id UUID REFERENCES public.auth_user_profiles(id) ON DELETE SET NULL,
  ledger_type TEXT NOT NULL,
  amount_change INT NOT NULL,
  balance_before INT NOT NULL,
  balance_after INT NOT NULL,
  reference_type VARCHAR(100),
  reference_id UUID,
  reason TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bill_credit_ledger_user_id
  ON public.bill_credit_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_bill_credit_ledger_created_at
  ON public.bill_credit_ledger(created_at DESC);

ALTER TABLE public.bill_credit_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_credit_ledger_select" ON public.bill_credit_ledger
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 4.4 bill_coupons (formerly coupons)
CREATE TABLE IF NOT EXISTS public.bill_coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  coupon_type TEXT NOT NULL,
  fixed_credits_amount INT,
  discount_percent NUMERIC(5,2),

  max_uses INT,
  max_uses_per_user INT DEFAULT 1,
  used_count INT DEFAULT 0,

  applicable_packages TEXT[],

  is_active BOOLEAN DEFAULT true,
  expires_at TIMESTAMPTZ,
  restricted_to_user_id UUID REFERENCES public.auth_user_profiles(id),

  created_by UUID REFERENCES public.auth_user_profiles(id),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT valid_coupon_code CHECK (code ~ '^[A-Z0-9]{4,20}$')
);

CREATE INDEX IF NOT EXISTS idx_bill_coupons_code ON public.bill_coupons(code);

ALTER TABLE public.bill_coupons ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_coupons_admin_only" ON public.bill_coupons FOR ALL USING (false);

-- 4.5 bill_credit_purchases (formerly credit_purchases)
CREATE TABLE IF NOT EXISTS public.bill_credit_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.auth_user_profiles(id) ON DELETE SET NULL,
  email_at_purchase VARCHAR(255),
  package_id TEXT NOT NULL,
  credits_purchased INT NOT NULL,
  price_cents INT NOT NULL,
  discount_percent NUMERIC(5,2) DEFAULT 0,
  display_savings_percent NUMERIC(5,2) DEFAULT 0,
  coupon_id UUID REFERENCES public.bill_coupons(id),
  coupon_code VARCHAR(50),
  payment_reference VARCHAR(255),
  payment_status TEXT DEFAULT 'completed',
  ledger_id BIGINT REFERENCES public.bill_credit_ledger(id),

  -- Withdrawal consent (§ 356 Abs. 5 BGB)
  withdrawal_consent_given BOOLEAN NOT NULL DEFAULT FALSE,
  withdrawal_consent_timestamp TIMESTAMPTZ,
  withdrawal_consent_text TEXT,

  -- IP tracking for legal compliance
  ip_address INET,
  ip_retention_extended BOOLEAN DEFAULT FALSE,
  ip_deleted_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT withdrawal_consent_consistency CHECK (
    (withdrawal_consent_given = TRUE AND withdrawal_consent_timestamp IS NOT NULL)
    OR (withdrawal_consent_given = FALSE)
  )
);

CREATE INDEX IF NOT EXISTS idx_bill_credit_purchases_user_id
  ON public.bill_credit_purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_bill_credit_purchases_email
  ON public.bill_credit_purchases(email_at_purchase);
CREATE INDEX IF NOT EXISTS idx_bill_credit_purchases_email_ci
  ON public.bill_credit_purchases(LOWER(email_at_purchase));

ALTER TABLE public.bill_credit_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_credit_purchases_select" ON public.bill_credit_purchases
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 4.6 bill_coupon_usages (formerly coupon_usages)
CREATE TABLE IF NOT EXISTS public.bill_coupon_usages (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  coupon_id UUID NOT NULL REFERENCES public.bill_coupons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,
  purchase_id UUID REFERENCES public.bill_credit_purchases(id),
  ledger_id BIGINT REFERENCES public.bill_credit_ledger(id),
  credits_applied INT,
  discount_applied_percent NUMERIC(5,2),
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(coupon_id, user_id)
);

ALTER TABLE public.bill_coupon_usages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_coupon_usages_select" ON public.bill_coupon_usages
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ============================================================================
-- SECTION 5: CONTENT DOMAIN (cnt_*)
-- ============================================================================

-- 5.1 cnt_books (formerly books)
-- Note: Whiteboard data is now stored in sess_whiteboard, not in book_data JSONB
CREATE TABLE IF NOT EXISTS public.cnt_books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,

  title TEXT NOT NULL DEFAULT 'Untitled Book',

  -- Complete ScribomateBookData as JSONB (without whiteboard - that's in sess_whiteboard)
  book_data JSONB NOT NULL DEFAULT '{}'::JSONB,

  -- UI state for recovery
  ui_state JSONB DEFAULT '{}'::JSONB,

  is_active BOOLEAN DEFAULT false,

  -- Sync metadata
  version INT NOT NULL DEFAULT 1,
  device_id TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_modified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cnt_books_user_id ON public.cnt_books(user_id);
CREATE INDEX IF NOT EXISTS idx_cnt_books_user_active
  ON public.cnt_books(user_id, is_active) WHERE is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_book_per_user
  ON public.cnt_books(user_id) WHERE is_active = true;

ALTER TABLE public.cnt_books ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cnt_books_select" ON public.cnt_books
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "cnt_books_insert" ON public.cnt_books
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cnt_books_update" ON public.cnt_books
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "cnt_books_delete" ON public.cnt_books
  FOR DELETE USING (auth.uid() = user_id);

-- 5.2 bill_usage_logs (formerly usage_logs)
-- Note: Placed here because it references cnt_books
CREATE TABLE IF NOT EXISTS public.bill_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,
  book_id UUID REFERENCES public.cnt_books(id) ON DELETE SET NULL,

  provider TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  operation_type VARCHAR(50) DEFAULT 'llm_call',
  model_name VARCHAR(255),

  input_tokens INT,
  output_tokens INT,

  cost_dollars NUMERIC(15,6),
  credits_deducted INT DEFAULT 0,

  duration_ms INT,
  success BOOLEAN NOT NULL DEFAULT true,
  error_message TEXT,
  meta JSONB DEFAULT '{}'::JSONB,

  ledger_id BIGINT REFERENCES public.bill_credit_ledger(id),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bill_usage_logs_user_timestamp
  ON public.bill_usage_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bill_usage_logs_book_id
  ON public.bill_usage_logs(book_id) WHERE book_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bill_usage_logs_model_name
  ON public.bill_usage_logs(model_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bill_usage_logs_operation_type
  ON public.bill_usage_logs(operation_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bill_usage_logs_ledger_id
  ON public.bill_usage_logs(ledger_id);

ALTER TABLE public.bill_usage_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bill_usage_logs_select" ON public.bill_usage_logs
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "bill_usage_logs_insert" ON public.bill_usage_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "bill_usage_logs_delete" ON public.bill_usage_logs
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================================================
-- SECTION 6: SESSION DOMAIN (sess_*) - NEW TABLES
-- ============================================================================

-- 6.1 sess_whiteboard (NEW - extracted from books.book_data.whiteboard)
CREATE TABLE IF NOT EXISTS public.sess_whiteboard (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,

  -- Optional link to book (after extraction)
  book_id UUID REFERENCES public.cnt_books(id) ON DELETE SET NULL,

  -- Session identity
  session_id TEXT NOT NULL,

  -- Workflow state
  current_phase TEXT NOT NULL DEFAULT 'phase0'
    CHECK (current_phase IN ('phase0', 'phase1', 'phase2', 'complete')),
  entry_strategy TEXT CHECK (entry_strategy IN ('dialog', 'decomposition', 'wild_ideas')),

  -- User classification (English values since i18n refactoring)
  user_type_detected TEXT CHECK (user_type_detected IN ('no_idea', 'vague_idea', 'clear_idea')),
  user_type_confidence NUMERIC(3,2) DEFAULT 0,

  -- Conversation
  conversation_history JSONB NOT NULL DEFAULT '[]'::JSONB,
  compressed_conversation JSONB,

  -- Ideation state
  readiness_score NUMERIC(3,2) DEFAULT 0,
  tag_cloud JSONB DEFAULT '[]'::JSONB,
  smart_options JSONB DEFAULT '[]'::JSONB,

  -- Extraction results (preserved on conversation delete per GDPR)
  extracted_prompts JSONB,

  -- Model selection
  selected_model TEXT,

  -- Context
  context JSONB DEFAULT '{}'::JSONB,

  -- Phase 0 data
  decomposition_tags JSONB DEFAULT '[]'::JSONB,
  selected_logline TEXT,
  selected_book_type TEXT,

  -- Feature tracking
  messages_since_topic_switch INT DEFAULT 0,

  -- Lifecycle
  is_complete BOOLEAN DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  navigated_at TIMESTAMPTZ,
  last_navigated_to TEXT,

  -- Metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(user_id, session_id)
);

CREATE INDEX IF NOT EXISTS idx_sess_whiteboard_user_id
  ON public.sess_whiteboard(user_id);
CREATE INDEX IF NOT EXISTS idx_sess_whiteboard_book_id
  ON public.sess_whiteboard(book_id) WHERE book_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sess_whiteboard_active
  ON public.sess_whiteboard(user_id, is_complete) WHERE is_complete = FALSE;

ALTER TABLE public.sess_whiteboard ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sess_whiteboard_select" ON public.sess_whiteboard
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "sess_whiteboard_insert" ON public.sess_whiteboard
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "sess_whiteboard_update" ON public.sess_whiteboard
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "sess_whiteboard_delete" ON public.sess_whiteboard
  FOR DELETE USING (auth.uid() = user_id);

-- 6.2 sess_ai_assistant (NEW - AI Assistant session persistence)
CREATE TABLE IF NOT EXISTS public.sess_ai_assistant (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,

  -- Session identity
  session_id TEXT NOT NULL,

  -- Mode (which AI assistant mode)
  mode TEXT NOT NULL CHECK (mode IN ('single', 'multi-pipeline', 'super-pipeline')),

  -- Title
  title TEXT,

  -- ============================================
  -- SUPER-PIPELINE MODE FIELDS
  -- ============================================

  -- Layer tracking (1=Intent, 2=Context, 3=Problem-Solving)
  current_layer INT DEFAULT 1 CHECK (current_layer IN (1, 2, 3)),

  -- Interaction mode
  interaction_mode TEXT DEFAULT 'AI_ASKS' CHECK (interaction_mode IN ('AI_ASKS', 'USER_ASKS')),

  -- Intent tracking
  intent TEXT,
  intent_confidence NUMERIC(3,2) DEFAULT 0,
  intent_evolution JSONB DEFAULT '[]'::JSONB,

  -- Context gathering (Layer 2)
  gathered_context JSONB DEFAULT '{}'::JSONB,
  context_completeness NUMERIC(3,2) DEFAULT 0,
  question_iteration INT DEFAULT 0,

  -- ============================================
  -- COMMON FIELDS (ALL MODES)
  -- ============================================

  -- Conversation history
  conversation_history JSONB NOT NULL DEFAULT '[]'::JSONB,

  -- Initial prompt (for reference)
  initial_prompt TEXT,

  -- Results (mode-specific)
  results JSONB DEFAULT '{}'::JSONB,

  -- ============================================
  -- MULTI-PIPELINE MODE FIELDS
  -- ============================================

  selected_pipelines JSONB DEFAULT '[]'::JSONB,
  pipeline_recommendations JSONB DEFAULT '[]'::JSONB,
  comparison_mode TEXT DEFAULT 'tabs' CHECK (comparison_mode IN ('tabs', 'side-by-side')),

  -- ============================================
  -- LIFECYCLE
  -- ============================================

  is_active BOOLEAN DEFAULT TRUE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_interaction_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(user_id, session_id)
);

CREATE INDEX IF NOT EXISTS idx_sess_ai_assistant_user_id
  ON public.sess_ai_assistant(user_id);
CREATE INDEX IF NOT EXISTS idx_sess_ai_assistant_mode
  ON public.sess_ai_assistant(user_id, mode);
CREATE INDEX IF NOT EXISTS idx_sess_ai_assistant_active
  ON public.sess_ai_assistant(user_id, is_active) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_sess_ai_assistant_recent
  ON public.sess_ai_assistant(user_id, last_interaction_at DESC);

ALTER TABLE public.sess_ai_assistant ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sess_ai_assistant_select" ON public.sess_ai_assistant
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "sess_ai_assistant_insert" ON public.sess_ai_assistant
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "sess_ai_assistant_update" ON public.sess_ai_assistant
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "sess_ai_assistant_delete" ON public.sess_ai_assistant
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================================================
-- SECTION 7: AUDIT DOMAIN (audit_*)
-- ============================================================================

-- 7.1 audit_tos_acceptances (formerly tos_acceptances)
CREATE TABLE IF NOT EXISTS public.audit_tos_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  email_at_acceptance VARCHAR(255) NOT NULL,
  tos_version VARCHAR(50) NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address INET,
  user_agent TEXT,
  acceptance_method VARCHAR(50) DEFAULT 'checkbox',
  ip_deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT fk_tos_user FOREIGN KEY (user_id)
    REFERENCES public.auth_user_profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_tos_email
  ON public.audit_tos_acceptances(email_at_acceptance);
CREATE INDEX IF NOT EXISTS idx_audit_tos_email_ci
  ON public.audit_tos_acceptances(LOWER(email_at_acceptance));
CREATE INDEX IF NOT EXISTS idx_audit_tos_user_id
  ON public.audit_tos_acceptances(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_tos_accepted_at
  ON public.audit_tos_acceptances(accepted_at);

ALTER TABLE public.audit_tos_acceptances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit_tos_acceptances_select" ON public.audit_tos_acceptances
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "audit_tos_acceptances_insert" ON public.audit_tos_acceptances
  FOR INSERT TO authenticated WITH CHECK (true);

COMMENT ON TABLE public.audit_tos_acceptances IS
  'AGB acceptances - retained 8 years per § 147 AO. IP deleted after 6 months.';

COMMENT ON COLUMN public.audit_tos_acceptances.email_at_acceptance IS
  'Email snapshot at acceptance time. Required for identification after user account deletion (GDPR Art. 17 Abs. 3).';

-- 7.2 audit_data_deletion_log (formerly data_deletion_log)
CREATE TABLE IF NOT EXISTS public.audit_data_deletion_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name VARCHAR(100) NOT NULL,
  deletion_type VARCHAR(50) NOT NULL,
  records_affected INT NOT NULL,
  deletion_reason VARCHAR(255),
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB
);

CREATE INDEX IF NOT EXISTS idx_audit_deletion_log_table
  ON public.audit_data_deletion_log(table_name);
CREATE INDEX IF NOT EXISTS idx_audit_deletion_log_executed_at
  ON public.audit_data_deletion_log(executed_at);

ALTER TABLE public.audit_data_deletion_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit_deletion_log_select" ON public.audit_data_deletion_log
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "audit_deletion_log_insert" ON public.audit_data_deletion_log
  FOR INSERT TO service_role WITH CHECK (true);

-- ============================================================================
-- SECTION 8: FUNCTIONS - Trigger Functions
-- ============================================================================

-- 8.1 Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 8.2 Books last_modified trigger
CREATE OR REPLACE FUNCTION public.update_books_last_modified()
RETURNS TRIGGER AS $$
BEGIN
  NEW.last_modified_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 8.3 Quota period end date validation
CREATE OR REPLACE FUNCTION public.set_quota_period_end_date()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.period_end_date IS NULL OR NEW.period_end_date <= NEW.period_start_date THEN
    NEW.period_end_date := NEW.period_start_date + INTERVAL '1 month';
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- SECTION 9: FUNCTIONS - User Management
-- ============================================================================

-- 9.1 Handle new user registration (auth.users -> auth_user_profiles)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.auth_user_profiles (id, email, tier)
  VALUES (NEW.id, NEW.email, 'registered');
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 9.2 Handle new profile (auth_user_profiles -> bill_user_quotas)
CREATE OR REPLACE FUNCTION public.handle_new_profile()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tier_config RECORD;
BEGIN
  SELECT * INTO tier_config FROM public.bill_tier_configs WHERE tier = NEW.tier;

  IF tier_config IS NULL THEN
    RAISE EXCEPTION 'Tier configuration not found for tier: %', NEW.tier;
  END IF;

  INSERT INTO public.bill_user_quotas (
    user_id,
    tier,
    period_start_date,
    period_end_date,
    credits
  ) VALUES (
    NEW.id,
    NEW.tier,
    CURRENT_DATE,
    (CURRENT_DATE + INTERVAL '1 month')::DATE,
    COALESCE(tier_config.monthly_credits_included, 0)
  )
  ON CONFLICT (user_id, period_start_date) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 9.3 Log subscription upgrades
CREATE OR REPLACE FUNCTION public.log_subscription_upgrade()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.tier <> OLD.tier THEN
    INSERT INTO public.bill_subscription_history (
      user_id,
      previous_tier,
      new_tier,
      upgrade_reason
    ) VALUES (
      NEW.id,
      OLD.tier,
      NEW.tier,
      'manual_upgrade'
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SECTION 10: FUNCTIONS - Quota Management
-- ============================================================================

-- 10.1 Get current quota with tier config
CREATE OR REPLACE FUNCTION public.get_current_quota(p_user_id UUID)
RETURNS TABLE (
  quota_id UUID,
  user_id UUID,
  tier TEXT,
  period_start_date DATE,
  period_end_date DATE,
  credits_total INT,
  credits_remaining INT,
  credits_used INT,
  display_name TEXT,
  allowed_providers TEXT[],
  monthly_price NUMERIC,
  profit_margin NUMERIC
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
    tc.monthly_credits_included as credits_total,
    uq.credits as credits_remaining,
    (tc.monthly_credits_included - uq.credits) as credits_used,
    tc.display_name,
    tc.allowed_providers,
    tc.monthly_price,
    tc.profit_margin
  FROM public.bill_user_quotas uq
  JOIN public.bill_tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- 10.2 Get simple credits summary
CREATE OR REPLACE FUNCTION public.get_user_credits_summary(p_user_id UUID)
RETURNS TABLE (
  credits_remaining INT,
  credits_total INT,
  credits_used INT,
  tier TEXT,
  period_end_date DATE
)
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    uq.credits as credits_remaining,
    tc.monthly_credits_included as credits_total,
    (tc.monthly_credits_included - uq.credits) as credits_used,
    uq.tier,
    uq.period_end_date
  FROM public.bill_user_quotas uq
  JOIN public.bill_tier_configs tc ON uq.tier = tc.tier
  WHERE uq.user_id = p_user_id
    AND uq.period_start_date <= CURRENT_DATE
    AND uq.period_end_date > CURRENT_DATE
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SECTION 11: FUNCTIONS - Credit Operations
-- ============================================================================

-- 11.1 Deduct user credits
CREATE OR REPLACE FUNCTION public.deduct_user_credits(
  p_user_id UUID,
  p_credits_to_deduct INT,
  p_operation_type VARCHAR
)
RETURNS TABLE (
  success BOOLEAN,
  credits_remaining INT,
  message VARCHAR,
  ledger_id BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
  v_period_start DATE;
  v_ledger_id BIGINT;
BEGIN
  SELECT q.credits, q.period_start_date INTO v_current_credits, v_period_start
  FROM public.bill_user_quotas q
  WHERE q.user_id = p_user_id
    AND q.period_start_date <= CURRENT_DATE
    AND q.period_end_date > CURRENT_DATE
  LIMIT 1;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'No active quota found for user'::VARCHAR, NULL::BIGINT;
    RETURN;
  END IF;

  IF v_current_credits < p_credits_to_deduct THEN
    RETURN QUERY SELECT false, v_current_credits, 'Insufficient credits'::VARCHAR, NULL::BIGINT;
    RETURN;
  END IF;

  v_new_credits := v_current_credits - p_credits_to_deduct;

  UPDATE public.bill_user_quotas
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

-- 11.2 Add credits to user
CREATE OR REPLACE FUNCTION public.add_credits_to_user(
  p_user_id UUID,
  p_credits_amount INT,
  p_ledger_type TEXT,
  p_coupon_id UUID DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS TABLE (success BOOLEAN, message VARCHAR, new_balance INT, ledger_id BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_credits INT;
  v_new_credits INT;
  v_ledger_id BIGINT;
BEGIN
  SELECT COALESCE(q.credits, 0) INTO v_current_credits
  FROM public.bill_user_quotas q
  WHERE q.user_id = p_user_id
  LIMIT 1;

  v_new_credits := v_current_credits + p_credits_amount;

  UPDATE public.bill_user_quotas
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.bill_user_quotas (user_id, tier, credits, created_at, updated_at)
    VALUES (p_user_id, 'registered', v_new_credits, NOW(), NOW());
  END IF;

  INSERT INTO public.bill_credit_ledger (user_id, ledger_type, amount_change, balance_before, balance_after, reason, metadata)
  VALUES (p_user_id, p_ledger_type, p_credits_amount, v_current_credits, v_new_credits, p_ledger_type, p_metadata)
  RETURNING id INTO v_ledger_id;

  IF p_coupon_id IS NOT NULL THEN
    INSERT INTO public.bill_coupon_usages (coupon_id, user_id, ledger_id)
    VALUES (p_coupon_id, p_user_id, v_ledger_id)
    ON CONFLICT (coupon_id, user_id) DO UPDATE SET used_at = NOW();

    UPDATE public.bill_coupons SET used_count = used_count + 1 WHERE id = p_coupon_id;
  END IF;

  RETURN QUERY SELECT true, 'Credits added successfully'::VARCHAR, v_new_credits, v_ledger_id;
END;
$$;

-- 11.3 Increment user credits (for tier upgrades)
CREATE OR REPLACE FUNCTION public.increment_user_credits(
  p_user_id UUID,
  p_credits_to_add INT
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
  v_new_credits INT;
BEGIN
  SELECT q.credits INTO v_current_credits
  FROM public.bill_user_quotas q
  WHERE q.user_id = p_user_id
  ORDER BY q.updated_at DESC
  LIMIT 1;

  IF v_current_credits IS NULL THEN
    RETURN QUERY SELECT false, 0, 'No quota record found for user'::VARCHAR;
    RETURN;
  END IF;

  v_new_credits := v_current_credits + p_credits_to_add;

  UPDATE public.bill_user_quotas
  SET credits = v_new_credits, updated_at = NOW()
  WHERE user_id = p_user_id
    AND id = (
      SELECT id FROM public.bill_user_quotas
      WHERE user_id = p_user_id
      ORDER BY updated_at DESC
      LIMIT 1
    );

  RETURN QUERY SELECT true, v_new_credits, 'Credits incremented successfully'::VARCHAR;
END;
$$;

-- 11.4 Upgrade user tier atomically
CREATE OR REPLACE FUNCTION public.upgrade_user_tier_atomic(
  p_user_id UUID,
  p_new_tier VARCHAR,
  p_credits_to_add INT
)
RETURNS TABLE (
  success BOOLEAN,
  message VARCHAR,
  tier_updated VARCHAR,
  credits_added INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_previous_tier VARCHAR;
BEGIN
  SELECT up.tier INTO v_previous_tier
  FROM public.auth_user_profiles up
  WHERE up.id = p_user_id
  FOR UPDATE;

  IF v_previous_tier IS NULL THEN
    RETURN QUERY SELECT false, 'User profile not found'::VARCHAR, NULL::VARCHAR, 0;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.bill_user_quotas WHERE user_id = p_user_id
  ) THEN
    INSERT INTO public.bill_user_quotas (
      user_id, tier, credits, period_start_date, period_end_date, created_at, updated_at
    ) VALUES (
      p_user_id, p_new_tier, p_credits_to_add, CURRENT_DATE,
      CURRENT_DATE + INTERVAL '1 month', NOW(), NOW()
    );
  ELSE
    UPDATE public.bill_user_quotas
    SET credits = credits + p_credits_to_add, tier = p_new_tier, updated_at = NOW()
    WHERE user_id = p_user_id;
  END IF;

  UPDATE public.auth_user_profiles
  SET tier = p_new_tier, updated_at = NOW()
  WHERE id = p_user_id;

  RETURN QUERY SELECT
    true,
    format('User upgraded from %s to %s with %s credits', COALESCE(v_previous_tier, 'unknown'), p_new_tier, p_credits_to_add)::VARCHAR,
    p_new_tier,
    p_credits_to_add;
END;
$$;

-- ============================================================================
-- SECTION 12: FUNCTIONS - Usage Logging
-- ============================================================================

-- 12.1 Log usage and deduct credits
CREATE OR REPLACE FUNCTION public.log_usage_and_deduct_credits(
  p_user_id UUID,
  p_book_id UUID,
  p_operation_type VARCHAR,
  p_model_name VARCHAR,
  p_input_tokens INT,
  p_output_tokens INT,
  p_cost_dollars NUMERIC,
  p_provider VARCHAR DEFAULT 'unknown',
  p_endpoint VARCHAR DEFAULT '/api/unknown'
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
  v_ledger_id BIGINT;
BEGIN
  v_credits_to_deduct := ROUND(p_cost_dollars * 100000);

  SELECT d.success, d.credits_remaining, d.message, d.ledger_id
  INTO v_success, v_remaining, v_message, v_ledger_id
  FROM public.deduct_user_credits(p_user_id, v_credits_to_deduct, p_operation_type) d;

  INSERT INTO public.bill_usage_logs (
    user_id, book_id, provider, endpoint, operation_type, model_name,
    input_tokens, output_tokens, cost_dollars, credits_deducted,
    success, error_message, ledger_id
  ) VALUES (
    p_user_id, p_book_id, p_provider, p_endpoint, p_operation_type, p_model_name,
    p_input_tokens, p_output_tokens, p_cost_dollars,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    v_success,
    CASE WHEN NOT v_success THEN v_message ELSE NULL END,
    v_ledger_id
  ) RETURNING id INTO v_log_id;

  IF v_ledger_id IS NOT NULL THEN
    UPDATE public.bill_credit_ledger
    SET reference_type = 'usage_log_id', reference_id = v_log_id
    WHERE id = v_ledger_id;
  END IF;

  RETURN QUERY SELECT
    v_log_id, v_success,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    COALESCE(v_remaining, 0),
    CASE WHEN NOT v_success THEN v_message ELSE NULL END;
END;
$$;

-- ============================================================================
-- SECTION 13: FUNCTIONS - Coupon Validation
-- ============================================================================

-- 13.1 Validate coupon
CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_coupon_code TEXT,
  p_user_id UUID
)
RETURNS TABLE (
  valid BOOLEAN,
  message VARCHAR,
  coupon_id UUID,
  coupon_type TEXT,
  credits_amount INT,
  discount_percent NUMERIC,
  applicable_packages TEXT[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon RECORD;
  v_already_used BOOLEAN;
BEGIN
  SELECT c.* INTO v_coupon
  FROM public.bill_coupons c
  WHERE UPPER(c.code) = UPPER(p_coupon_code)
  FOR UPDATE NOWAIT;

  IF v_coupon IS NULL THEN
    RETURN QUERY SELECT false, 'Coupon code not found'::VARCHAR, NULL::UUID, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF NOT v_coupon.is_active THEN
    RETURN QUERY SELECT false, 'Coupon is inactive'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF v_coupon.restricted_to_user_id IS NOT NULL AND v_coupon.restricted_to_user_id != p_user_id THEN
    RETURN QUERY SELECT false, 'This coupon is restricted to another user'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW() THEN
    RETURN QUERY SELECT false, 'Coupon has expired'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RETURN QUERY SELECT false, 'Coupon usage limit reached'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.bill_coupon_usages
    WHERE coupon_id = v_coupon.id AND user_id = p_user_id
  ) INTO v_already_used;

  IF v_already_used AND v_coupon.max_uses_per_user < 2 THEN
    RETURN QUERY SELECT false, 'You have already used this coupon'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  RETURN QUERY SELECT true, 'Coupon is valid'::VARCHAR, v_coupon.id, v_coupon.coupon_type,
    v_coupon.fixed_credits_amount, v_coupon.discount_percent, v_coupon.applicable_packages;
END;
$$;

-- ============================================================================
-- SECTION 14: FUNCTIONS - Legal Compliance
-- ============================================================================

-- 14.1 Record ToS acceptance
CREATE OR REPLACE FUNCTION public.record_tos_acceptance(
  p_user_id UUID,
  p_email VARCHAR,
  p_tos_version VARCHAR,
  p_ip_address INET,
  p_user_agent TEXT DEFAULT NULL,
  p_acceptance_method VARCHAR DEFAULT 'checkbox'
)
RETURNS TABLE (
  success BOOLEAN,
  acceptance_id UUID,
  message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acceptance_id UUID;
BEGIN
  SELECT id INTO v_acceptance_id
  FROM public.audit_tos_acceptances
  WHERE user_id = p_user_id AND tos_version = p_tos_version
  LIMIT 1;

  IF v_acceptance_id IS NOT NULL THEN
    RETURN QUERY SELECT true, v_acceptance_id, 'Already accepted this version'::VARCHAR;
    RETURN;
  END IF;

  INSERT INTO public.audit_tos_acceptances (
    user_id, email_at_acceptance, tos_version, ip_address, user_agent, acceptance_method
  ) VALUES (
    p_user_id, p_email, p_tos_version, p_ip_address, p_user_agent, p_acceptance_method
  ) RETURNING id INTO v_acceptance_id;

  RETURN QUERY SELECT true, v_acceptance_id, 'ToS acceptance recorded'::VARCHAR;
END;
$$;

-- 14.2 Record credit purchase with consent
CREATE OR REPLACE FUNCTION public.record_credit_purchase_with_consent(
  p_user_id UUID,
  p_email VARCHAR,
  p_package_id TEXT,
  p_credits_purchased INT,
  p_price_cents INT,
  p_withdrawal_consent BOOLEAN,
  p_withdrawal_consent_timestamp TIMESTAMPTZ,
  p_withdrawal_consent_text TEXT,
  p_payment_reference VARCHAR DEFAULT NULL,
  p_payment_status TEXT DEFAULT 'pending',
  p_coupon_id UUID DEFAULT NULL
)
RETURNS TABLE (
  success BOOLEAN,
  purchase_id UUID,
  message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_purchase_id UUID;
BEGIN
  IF p_payment_status = 'completed' AND NOT p_withdrawal_consent THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Withdrawal consent required for purchase'::VARCHAR;
    RETURN;
  END IF;

  INSERT INTO public.bill_credit_purchases (
    user_id, email_at_purchase, package_id, credits_purchased, price_cents,
    withdrawal_consent_given, withdrawal_consent_timestamp, withdrawal_consent_text,
    payment_reference, payment_status, coupon_id
  ) VALUES (
    p_user_id, p_email, p_package_id, p_credits_purchased, p_price_cents,
    p_withdrawal_consent, p_withdrawal_consent_timestamp, p_withdrawal_consent_text,
    p_payment_reference, p_payment_status, p_coupon_id
  ) RETURNING id INTO v_purchase_id;

  RETURN QUERY SELECT true, v_purchase_id, 'Purchase recorded'::VARCHAR;
END;
$$;

-- 14.3 Pseudonymize user account (GDPR deletion)
CREATE OR REPLACE FUNCTION public.pseudonymize_user_account(
  p_user_id UUID
)
RETURNS TABLE (
  success BOOLEAN,
  message VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email VARCHAR;
BEGIN
  SELECT email INTO v_email FROM public.auth_user_profiles WHERE id = p_user_id;

  IF v_email IS NULL THEN
    RETURN QUERY SELECT false, 'User not found'::VARCHAR;
    RETURN;
  END IF;

  DELETE FROM public.auth_user_preferences WHERE user_id = p_user_id;

  UPDATE public.auth_user_profiles
  SET
    email = 'deleted_' || p_user_id::TEXT || '@anonymized.local',
    display_name = NULL,
    avatar_url = NULL,
    deleted_at = NOW(),
    updated_at = NOW()
  WHERE id = p_user_id;

  RETURN QUERY SELECT true, 'Account pseudonymized. Legal records retained.'::VARCHAR;
END;
$$;

-- 14.4 Find legal records by email
CREATE OR REPLACE FUNCTION public.find_legal_records_by_email(
  p_email VARCHAR
)
RETURNS TABLE (
  record_type VARCHAR,
  record_id UUID,
  email VARCHAR,
  record_timestamp TIMESTAMPTZ,
  details JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    'tos_acceptance'::VARCHAR,
    t.id,
    t.email_at_acceptance,
    t.accepted_at,
    jsonb_build_object(
      'tos_version', t.tos_version,
      'ip_address', t.ip_address::TEXT,
      'acceptance_method', t.acceptance_method
    )
  FROM public.audit_tos_acceptances t
  WHERE LOWER(t.email_at_acceptance) = LOWER(p_email);

  RETURN QUERY
  SELECT
    'credit_purchase'::VARCHAR,
    cp.id,
    cp.email_at_purchase,
    cp.created_at,
    jsonb_build_object(
      'package_id', cp.package_id,
      'credits_purchased', cp.credits_purchased,
      'price_cents', cp.price_cents,
      'withdrawal_consent_given', cp.withdrawal_consent_given,
      'withdrawal_consent_timestamp', cp.withdrawal_consent_timestamp,
      'payment_status', cp.payment_status
    )
  FROM public.bill_credit_purchases cp
  WHERE LOWER(cp.email_at_purchase) = LOWER(p_email);
END;
$$;

-- ============================================================================
-- SECTION 15: FUNCTIONS - Data Cleanup
-- ============================================================================

-- 15.1 Cleanup old usage logs (6 months)
CREATE OR REPLACE FUNCTION public.cleanup_old_usage_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_count INT;
BEGIN
  WITH deleted AS (
    DELETE FROM public.bill_usage_logs
    WHERE created_at < NOW() - INTERVAL '6 months'
    RETURNING *
  )
  SELECT COUNT(*) INTO v_deleted_count FROM deleted;

  IF v_deleted_count > 0 THEN
    INSERT INTO public.audit_data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('bill_usage_logs', 'automatic', v_deleted_count, 'Retention policy: 6 months (Art. 6 Abs. 1 lit. f DSGVO)');
  END IF;
END;
$$;

-- 15.2 Cleanup ToS IP addresses (6 months)
CREATE OR REPLACE FUNCTION public.cleanup_tos_ip_addresses()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_count INT;
BEGIN
  WITH updated AS (
    UPDATE public.audit_tos_acceptances
    SET ip_address = NULL, ip_deleted_at = NOW()
    WHERE accepted_at < NOW() - INTERVAL '6 months'
      AND ip_address IS NOT NULL
    RETURNING *
  )
  SELECT COUNT(*) INTO v_updated_count FROM updated;

  IF v_updated_count > 0 THEN
    INSERT INTO public.audit_data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('audit_tos_acceptances', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;

-- 15.3 Cleanup purchase IP addresses (6 months)
CREATE OR REPLACE FUNCTION public.cleanup_purchase_ip_addresses()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_count INT;
BEGIN
  WITH updated AS (
    UPDATE public.bill_credit_purchases
    SET ip_address = NULL, ip_deleted_at = NOW()
    WHERE created_at < NOW() - INTERVAL '6 months'
      AND ip_address IS NOT NULL
      AND ip_retention_extended = FALSE
    RETURNING *
  )
  SELECT COUNT(*) INTO v_updated_count FROM updated;

  IF v_updated_count > 0 THEN
    INSERT INTO public.audit_data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('bill_credit_purchases', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;

-- 15.4 Cleanup old audit logs (3 years)
CREATE OR REPLACE FUNCTION public.cleanup_old_deletion_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.audit_data_deletion_log
  WHERE executed_at < NOW() - INTERVAL '3 years';
END;
$$;

-- ============================================================================
-- SECTION 16: TRIGGERS
-- ============================================================================

-- 16.1 Auth user creation trigger
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 16.2 Profile creation trigger
DROP TRIGGER IF EXISTS on_profile_created ON public.auth_user_profiles;
CREATE TRIGGER on_profile_created
  AFTER INSERT ON public.auth_user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_profile();

-- 16.3 Subscription upgrade trigger
DROP TRIGGER IF EXISTS tr_log_subscription_upgrade ON public.auth_user_profiles;
CREATE TRIGGER tr_log_subscription_upgrade
  AFTER UPDATE OF tier ON public.auth_user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.log_subscription_upgrade();

-- 16.4 Updated_at triggers
DROP TRIGGER IF EXISTS update_auth_user_profiles_timestamp ON public.auth_user_profiles;
CREATE TRIGGER update_auth_user_profiles_timestamp
  BEFORE UPDATE ON public.auth_user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_auth_user_preferences_timestamp ON public.auth_user_preferences;
CREATE TRIGGER update_auth_user_preferences_timestamp
  BEFORE UPDATE ON public.auth_user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_bill_tier_configs_timestamp ON public.bill_tier_configs;
CREATE TRIGGER update_bill_tier_configs_timestamp
  BEFORE UPDATE ON public.bill_tier_configs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_bill_user_quotas_timestamp ON public.bill_user_quotas;
CREATE TRIGGER update_bill_user_quotas_timestamp
  BEFORE UPDATE ON public.bill_user_quotas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_cfg_model_configs_timestamp ON public.cfg_model_configs;
CREATE TRIGGER update_cfg_model_configs_timestamp
  BEFORE UPDATE ON public.cfg_model_configs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_cnt_books_timestamp ON public.cnt_books;
CREATE TRIGGER update_cnt_books_timestamp
  BEFORE UPDATE ON public.cnt_books
  FOR EACH ROW EXECUTE FUNCTION public.update_books_last_modified();

DROP TRIGGER IF EXISTS update_sess_whiteboard_timestamp ON public.sess_whiteboard;
CREATE TRIGGER update_sess_whiteboard_timestamp
  BEFORE UPDATE ON public.sess_whiteboard
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_sess_ai_assistant_timestamp ON public.sess_ai_assistant;
CREATE TRIGGER update_sess_ai_assistant_timestamp
  BEFORE UPDATE ON public.sess_ai_assistant
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 16.5 Quota period validation trigger
DROP TRIGGER IF EXISTS trg_set_quota_period_end_date ON public.bill_user_quotas;
CREATE TRIGGER trg_set_quota_period_end_date
  BEFORE INSERT OR UPDATE ON public.bill_user_quotas
  FOR EACH ROW EXECUTE FUNCTION public.set_quota_period_end_date();

-- ============================================================================
-- SECTION 17: VIEW - Credit Summary
-- ============================================================================

DROP VIEW IF EXISTS public.bill_user_credit_summary CASCADE;

CREATE VIEW public.bill_user_credit_summary
WITH (security_invoker=true)
AS
SELECT
  up.id as user_id,
  up.tier,
  COALESCE(q.credits, 0) as credits_remaining,
  COUNT(cp.id) FILTER (WHERE cp.payment_status = 'completed') as packages_purchased,
  SUM(cp.credits_purchased) FILTER (WHERE cp.payment_status = 'completed') as total_credits_purchased,
  MAX(cl.created_at) as last_transaction
FROM public.auth_user_profiles up
LEFT JOIN public.bill_user_quotas q ON up.id = q.user_id
LEFT JOIN public.bill_credit_purchases cp ON up.id = cp.user_id
LEFT JOIN public.bill_credit_ledger cl ON up.id = cl.user_id
GROUP BY up.id, up.tier, q.credits;

COMMENT ON VIEW public.bill_user_credit_summary IS
  'SECURITY INVOKER view - uses caller permissions, respects RLS on base tables';

-- ============================================================================
-- SECTION 18: GRANTS
-- ============================================================================

-- Schema usage
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Config tables (public read)
GRANT SELECT ON public.cfg_model_configs TO anon, authenticated;
GRANT SELECT ON public.bill_tier_configs TO anon, authenticated;

-- Auth tables
GRANT ALL ON public.auth_user_profiles TO authenticated;
GRANT ALL ON public.auth_user_preferences TO authenticated;

-- Billing tables
GRANT SELECT, INSERT ON public.bill_user_quotas TO authenticated;
GRANT SELECT ON public.bill_subscription_history TO authenticated;
GRANT SELECT ON public.bill_credit_ledger TO authenticated;
GRANT SELECT ON public.bill_credit_purchases TO authenticated;
GRANT SELECT ON public.bill_coupon_usages TO authenticated;

-- Content tables
GRANT ALL ON public.cnt_books TO authenticated;

-- Session tables
GRANT ALL ON public.sess_whiteboard TO authenticated;
GRANT ALL ON public.sess_ai_assistant TO authenticated;

-- Usage logs
GRANT SELECT, INSERT ON public.bill_usage_logs TO authenticated;

-- Audit tables
GRANT SELECT, INSERT ON public.audit_tos_acceptances TO authenticated;
GRANT SELECT ON public.audit_data_deletion_log TO authenticated;

-- View
GRANT SELECT ON public.bill_user_credit_summary TO authenticated;

-- Functions for authenticated users
GRANT EXECUTE ON FUNCTION public.get_current_quota(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_credits_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_user_credits(UUID, INT, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_credits_to_user(UUID, INT, TEXT, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_user_credits(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upgrade_user_tier_atomic(UUID, VARCHAR, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_tos_acceptance(UUID, VARCHAR, VARCHAR, INET, TEXT, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_credit_purchase_with_consent(UUID, VARCHAR, TEXT, INT, INT, BOOLEAN, TIMESTAMPTZ, TEXT, VARCHAR, TEXT, UUID) TO authenticated;

-- Functions for service role only
GRANT EXECUTE ON FUNCTION public.pseudonymize_user_account(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.find_legal_records_by_email(VARCHAR) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_old_usage_logs() TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_tos_ip_addresses() TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_purchase_ip_addresses() TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_old_deletion_logs() TO service_role;

-- ============================================================================
-- SECTION 19: SEED DATA
-- ============================================================================

-- 19.1 Tier configurations (2 records)
INSERT INTO public.bill_tier_configs (
  tier, display_name, monthly_price, profit_margin, monthly_credits_included, allowed_providers
) VALUES
  ('unregistered', 'Unregistered', 0.00, 0.00, 0, ARRAY['ollama']::TEXT[]),
  ('registered', 'Registered', 0.00, 0.00, 0, ARRAY['ollama']::TEXT[])
ON CONFLICT (tier) DO NOTHING;

-- 19.2 Model configurations (15 records)
INSERT INTO public.cfg_model_configs (
  model_name, provider, cost_per_million_input_tokens, cost_per_million_output_tokens,
  active, description, quality_score, speed_score, cost_score, model_family
) VALUES
  -- Legacy direct provider models (inactive, kept for history)
  ('claude-sonnet-4-5-20250902', 'anthropic', 3.0000, 15.0000, false,
   'Claude 4.5 Sonnet - Best for most tasks', 9, 6, 3, 'claude-sonnet-4-5'),
  ('claude-haiku-4-5-20251001', 'anthropic', 1.0000, 5.0000, false,
   'Claude 4.5 Haiku - Fast and cost-effective', 7, 8, 7, 'claude-haiku-4-5'),
  ('gemini-2.5-pro', 'google', 1.2500, 10.0000, false,
   'Gemini 2.5 Pro - Most capable model', 8, 6, 6, 'gemini-2.5-pro'),
  ('gemini-2.5-flash', 'google', 0.3000, 2.5000, false,
   'Gemini 2.5 Flash - Fast and efficient', 5, 9, 9, 'gemini-2.5-flash'),
  ('gemini-2.5-flash-lite', 'google', 0.1000, 0.4000, false,
   'Gemini 2.5 Flash Lite - Lowest cost option', 3, 10, 10, 'gemini-2.5-flash-lite'),
  ('gemini-3-pro-preview', 'google', 2.0000, 12.0000, false,
   'Gemini 3 Pro (Preview) - Most advanced multimodal model (November 2025)', 9, 6, 2, 'gemini-3-pro'),
  -- Requesty.AI models (active, EU-hosted)
  ('bedrock/claude-sonnet-4-5@eu-central-1', 'requesty', 3.0000, 15.0000, true,
   'Claude 4.5 Sonnet via Bedrock (EU)', 7, 3, 2, 'claude-sonnet-4-5'),
  ('bedrock/claude-haiku-4-5@eu-central-1', 'requesty', 1.0000, 5.0000, true,
   'Claude 4.5 Haiku via Bedrock (EU)', 4, 3, 7, 'claude-haiku-4-5'),
  ('coding/gemini-2.5-pro@europe-central2', 'requesty', 1.2500, 10.0000, true,
   'Gemini 2.5 Pro via Coding (EU)', 7, 5, 4, 'gemini-2.5-pro'),
  ('coding/gemini-2.5-flash@europe-central2', 'requesty', 0.3000, 2.5000, false,
   'Gemini 2.5 Flash via Coding (EU)', 4, 8, 8, 'gemini-2.5-flash'),
  ('vertex/gemini-2.5-flash-lite@europe-central2', 'requesty', 0.1000, 0.4000, true,
   'Gemini 2.5 Flash Lite via Vertex (EU)', 2, 10, 10, 'gemini-2.5-flash-lite'),
  ('vertex/gemini-3-pro-preview', 'requesty', 2.0000, 12.0000, true,
   'Gemini 3 Pro Preview via Vertex', 10, 5, 2, 'gemini-3-pro'),
  ('azure/gpt-5.1@swedencentral', 'requesty', 1.2500, 10.0000, true,
   'GPT-5.1 via Azure Sweden (EU)', 6, 3, 4, 'gpt-5.1'),
  ('azure/gpt-5-mini@swedencentral', 'requesty', 0.2500, 2.0000, true,
   'GPT-5 Mini via Azure Sweden (EU)', 3, 3, 9, 'gpt-5-mini'),
  ('vertex/gemini-3-flash-preview', 'requesty', 0.5000, 3.0000, true,
   NULL, 6, 9, 8, 'gemini-3-flash')
ON CONFLICT (model_name) DO UPDATE SET
  cost_per_million_input_tokens = EXCLUDED.cost_per_million_input_tokens,
  cost_per_million_output_tokens = EXCLUDED.cost_per_million_output_tokens,
  active = EXCLUDED.active,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  model_family = EXCLUDED.model_family,
  updated_at = NOW();

-- ============================================================================
-- SECTION 20: PG_CRON JOBS (Optional - requires pg_cron extension)
-- ============================================================================

-- Enable pg_cron extension (must be done by superuser)
-- Uncomment these lines after enabling pg_cron in Supabase Dashboard
/*
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Unschedule existing jobs if they exist
SELECT cron.unschedule('cleanup_usage_logs') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_usage_logs');
SELECT cron.unschedule('cleanup_tos_ip') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_tos_ip');
SELECT cron.unschedule('cleanup_purchase_ip') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_purchase_ip');
SELECT cron.unschedule('cleanup_audit_logs') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_audit_logs');

-- Usage Logs: Daily at 2:00 AM
SELECT cron.schedule('cleanup_usage_logs', '0 2 * * *', 'SELECT cleanup_old_usage_logs()');

-- ToS IP Addresses: Daily at 3:00 AM
SELECT cron.schedule('cleanup_tos_ip', '0 3 * * *', 'SELECT cleanup_tos_ip_addresses()');

-- Purchase IP Addresses: Daily at 4:00 AM
SELECT cron.schedule('cleanup_purchase_ip', '0 4 * * *', 'SELECT cleanup_purchase_ip_addresses()');

-- Audit Logs: Monthly on 1st at 5:00 AM
SELECT cron.schedule('cleanup_audit_logs', '0 5 1 * *', 'SELECT cleanup_old_deletion_logs()');
*/

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
--
-- Tables created (16):
--   - cfg_model_configs
--   - bill_tier_configs
--   - auth_user_profiles
--   - auth_user_preferences
--   - bill_user_quotas
--   - bill_subscription_history
--   - bill_credit_ledger
--   - bill_coupons
--   - bill_credit_purchases
--   - bill_coupon_usages
--   - cnt_books
--   - bill_usage_logs
--   - sess_whiteboard (NEW)
--   - sess_ai_assistant (NEW)
--   - audit_tos_acceptances
--   - audit_data_deletion_log
--
-- Views created (1):
--   - bill_user_credit_summary
--
-- Functions created (20+)
-- Triggers created (10+)
-- Seed data inserted (17 records)
--
-- ============================================================================
