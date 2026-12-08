-- ============================================================================
-- STEP 1: Cleanup Legacy Columns & Safe Migration of Tiers
-- ============================================================================

-- 1. Drop legacy columns
ALTER TABLE public.tier_configs
  DROP COLUMN IF EXISTS llm_budget_cents,
  DROP COLUMN IF EXISTS tts_call_limit,
  DROP COLUMN IF EXISTS anthropic_input_per_1m_tokens,
  DROP COLUMN IF EXISTS anthropic_output_per_1m_tokens,
  DROP COLUMN IF EXISTS ollama_output_per_1k_tokens,
  DROP COLUMN IF EXISTS tts_per_call_cents;

-- 2. Ensure new valid tiers exist
INSERT INTO public.tier_configs (
  tier, display_name,
  monthly_price, profit_margin, monthly_credits_included,
  allowed_providers
) VALUES
  (
    'unregistered', 'Unregistered',
    0, 0, 0,
    ARRAY['ollama']::TEXT[]
  ),
  (
    'registered', 'Registered',
    0, 0, 0,
    ARRAY['ollama']::TEXT[]
  )
ON CONFLICT (tier) DO NOTHING;

-- 3. Migrate existing users
UPDATE public.user_profiles
SET tier = 'registered'
WHERE tier NOT IN ('unregistered', 'registered');

-- 4. Migrate existing quotas
UPDATE public.user_quotas
SET tier = 'registered'
WHERE tier NOT IN ('unregistered', 'registered');

-- 5. Delete legacy tiers
DELETE FROM public.tier_configs
WHERE tier NOT IN ('unregistered', 'registered');

-- 6. Update user_profiles default tier from 'free' to 'registered'
ALTER TABLE public.user_profiles
  ALTER COLUMN tier SET DEFAULT 'registered';

-- 7. Update handle_new_user trigger to use 'registered' instead of 'free'
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, tier)
  VALUES (NEW.id, NEW.email, 'registered');
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    -- Profile already exists, ignore
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- STEP 2: Create credit_ledger - UNIFIED AUDIT TRAIL
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.credit_ledger (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS idx_credit_ledger_user_id ON public.credit_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_created_at ON public.credit_ledger(created_at DESC);

ALTER TABLE public.credit_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "credit_ledger_user_view" ON public.credit_ledger;
CREATE POLICY "credit_ledger_user_view"
  ON public.credit_ledger FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ============================================================================
-- STEP 3: Create credit_purchases
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.credit_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  package_id TEXT NOT NULL,
  credits_purchased INT NOT NULL,
  price_cents INT NOT NULL,
  discount_percent NUMERIC(5,2) DEFAULT 0,
  display_savings_percent NUMERIC(5,2) DEFAULT 0,
  coupon_id UUID,
  coupon_code VARCHAR(50),
  payment_reference VARCHAR(255),
  payment_status TEXT DEFAULT 'completed',
  ledger_id BIGINT REFERENCES public.credit_ledger(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_purchases_user_id ON public.credit_purchases(user_id);

ALTER TABLE public.credit_purchases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "credit_purchases_user_view" ON public.credit_purchases;
CREATE POLICY "credit_purchases_user_view"
  ON public.credit_purchases FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ============================================================================
-- STEP 4: Create coupons (Now with Personalization)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  coupon_type TEXT NOT NULL,
  fixed_credits_amount INT,
  discount_percent NUMERIC(5,2),
  
  -- Usage Limits
  max_uses INT, -- Global limit (e.g. 100 total redemptions)
  max_uses_per_user INT DEFAULT 1, -- Per user limit
  used_count INT DEFAULT 0,
  
  applicable_packages TEXT[],
  
  -- Security / Restrictions
  is_active BOOLEAN DEFAULT true,
  expires_at TIMESTAMPTZ,
  restricted_to_user_id UUID REFERENCES public.user_profiles(id), -- NEW: Personalization
  
  created_by UUID REFERENCES public.user_profiles(id),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  CONSTRAINT valid_coupon_code CHECK (code ~ '^[A-Z0-9]{4,20}$')
);

CREATE INDEX IF NOT EXISTS idx_coupons_code ON public.coupons(code);

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coupons_admin_only" ON public.coupons;
CREATE POLICY "coupons_admin_only" ON public.coupons FOR ALL USING (false);

-- ============================================================================
-- STEP 5: Create coupon_usages
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.coupon_usages (
  id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  purchase_id UUID REFERENCES public.credit_purchases(id),
  ledger_id BIGINT REFERENCES public.credit_ledger(id),
  credits_applied INT,
  discount_applied_percent NUMERIC(5,2),
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(coupon_id, user_id)
);

ALTER TABLE public.coupon_usages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coupon_usages_user_view" ON public.coupon_usages;
CREATE POLICY "coupon_usages_user_view"
  ON public.coupon_usages FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ============================================================================
-- STEP 6: Add ledger_id to usage_logs
-- ============================================================================

ALTER TABLE public.usage_logs
  ADD COLUMN IF NOT EXISTS ledger_id BIGINT REFERENCES public.credit_ledger(id);

CREATE INDEX IF NOT EXISTS idx_usage_logs_ledger_id ON public.usage_logs(ledger_id);

-- ============================================================================
-- STEP 7: RPC - Validate Coupon (Enhanced with Personalization Check)
-- ============================================================================

DROP FUNCTION IF EXISTS public.validate_coupon(TEXT, UUID) CASCADE;

CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_coupon_code TEXT,
  p_user_id UUID
)
RETURNS TABLE (
  valid BOOLEAN, message VARCHAR, coupon_id UUID, coupon_type TEXT,
  credits_amount INT, discount_percent NUMERIC, applicable_packages TEXT[]
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_coupon RECORD; v_already_used BOOLEAN;
BEGIN
  SELECT c.* INTO v_coupon FROM public.coupons c WHERE UPPER(c.code) = UPPER(p_coupon_code) FOR UPDATE NOWAIT;
  
  -- 1. Existence Check
  IF v_coupon IS NULL THEN RETURN QUERY SELECT false, 'Coupon code not found'::VARCHAR, NULL::UUID, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[]; RETURN; END IF;
  
  -- 2. Status Check
  IF NOT v_coupon.is_active THEN RETURN QUERY SELECT false, 'Coupon is inactive'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[]; RETURN; END IF;
  
  -- 3. Personalization Check (NEW)
  IF v_coupon.restricted_to_user_id IS NOT NULL AND v_coupon.restricted_to_user_id != p_user_id THEN
    RETURN QUERY SELECT false, 'This coupon is restricted to another user'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[]; 
    RETURN; 
  END IF;

  -- 4. Expiration Check
  IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW() THEN RETURN QUERY SELECT false, 'Coupon has expired'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[]; RETURN; END IF;
  
  -- 5. Global Limit Check
  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN RETURN QUERY SELECT false, 'Coupon usage limit reached'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[]; RETURN; END IF;
  
  -- 6. Per-User Limit Check
  SELECT EXISTS(SELECT 1 FROM public.coupon_usages WHERE coupon_id = v_coupon.id AND user_id = p_user_id) INTO v_already_used;
  IF v_already_used AND v_coupon.max_uses_per_user < 2 THEN RETURN QUERY SELECT false, 'You have already used this coupon'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[]; RETURN; END IF;
  
  RETURN QUERY SELECT true, 'Coupon is valid'::VARCHAR, v_coupon.id, v_coupon.coupon_type, v_coupon.fixed_credits_amount, v_coupon.discount_percent, v_coupon.applicable_packages;
END;
$$;
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, UUID) TO authenticated;

-- ============================================================================
-- STEP 8: RPC - Add Credits (INSERT INTO LEDGER)
-- ============================================================================

DROP FUNCTION IF EXISTS public.add_credits_to_user(UUID, INT, TEXT, UUID, JSONB) CASCADE;

CREATE OR REPLACE FUNCTION public.add_credits_to_user(
  p_user_id UUID, p_credits_amount INT, p_ledger_type TEXT, p_coupon_id UUID DEFAULT NULL, p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS TABLE (success BOOLEAN, message VARCHAR, new_balance INT, ledger_id BIGINT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_current_credits INT; v_new_credits INT; v_ledger_id BIGINT;
BEGIN
  SELECT COALESCE(q.credits, 0) INTO v_current_credits FROM public.user_quotas q WHERE q.user_id = p_user_id LIMIT 1;
  v_new_credits := v_current_credits + p_credits_amount;

  UPDATE public.user_quotas SET credits = v_new_credits, updated_at = NOW() WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.user_quotas (user_id, tier, credits, created_at, updated_at)
    VALUES (p_user_id, 'registered', v_new_credits, NOW(), NOW());
  END IF;

  INSERT INTO public.credit_ledger (user_id, ledger_type, amount_change, balance_before, balance_after, reason, metadata)
  VALUES (p_user_id, p_ledger_type, p_credits_amount, v_current_credits, v_new_credits, p_ledger_type, p_metadata) RETURNING id INTO v_ledger_id;
  IF p_coupon_id IS NOT NULL THEN
    INSERT INTO public.coupon_usages (coupon_id, user_id, ledger_id) VALUES (p_coupon_id, p_user_id, v_ledger_id) ON CONFLICT (coupon_id, user_id) DO UPDATE SET used_at = NOW();
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = p_coupon_id;
  END IF;
  RETURN QUERY SELECT true, 'Credits added successfully'::VARCHAR, v_new_credits, v_ledger_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.add_credits_to_user(UUID, INT, TEXT, UUID, JSONB) TO authenticated;

-- ============================================================================
-- STEP 9: UPDATE DEDUCT FUNCTION (RETURNS LEDGER ID)
-- ============================================================================

DROP FUNCTION IF EXISTS public.deduct_user_credits(UUID, INT, VARCHAR);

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
  FROM public.user_quotas q
  WHERE q.user_id = p_user_id AND q.period_start_date <= CURRENT_DATE AND q.period_end_date > CURRENT_DATE LIMIT 1;

  IF v_current_credits IS NULL THEN RETURN QUERY SELECT false, 0, 'No active quota found for user'::VARCHAR, NULL::BIGINT; RETURN; END IF;
  IF v_current_credits < p_credits_to_deduct THEN RETURN QUERY SELECT false, v_current_credits, 'Insufficient credits'::VARCHAR, NULL::BIGINT; RETURN; END IF;

  v_new_credits := v_current_credits - p_credits_to_deduct;
  UPDATE public.user_quotas SET credits = v_new_credits, updated_at = NOW() WHERE user_id = p_user_id AND period_start_date = v_period_start;

  INSERT INTO public.credit_ledger (
    user_id, ledger_type, amount_change, balance_before, balance_after, reason
  ) VALUES (
    p_user_id, 'deduction', -p_credits_to_deduct, v_current_credits, v_new_credits, p_operation_type
  ) RETURNING id INTO v_ledger_id;

  RETURN QUERY SELECT true, v_new_credits, 'Credits deducted successfully'::VARCHAR, v_ledger_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.deduct_user_credits(UUID, INT, VARCHAR) TO authenticated;

-- ============================================================================
-- STEP 10: UPDATE LOG & DEDUCT FUNCTION (SAVES LEDGER ID)
-- ============================================================================

DROP FUNCTION IF EXISTS public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR);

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

  INSERT INTO public.usage_logs (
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
    UPDATE public.credit_ledger
    SET reference_type = 'usage_log_id',
        reference_id = v_log_id
    WHERE id = v_ledger_id;
  END IF;

  RETURN QUERY SELECT
    v_log_id, v_success,
    CASE WHEN v_success THEN v_credits_to_deduct ELSE 0 END,
    COALESCE(v_remaining, 0),
    CASE WHEN NOT v_success THEN v_message ELSE NULL END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_usage_and_deduct_credits(UUID, UUID, VARCHAR, VARCHAR, INT, INT, NUMERIC, VARCHAR, VARCHAR) TO authenticated;

-- ============================================================================
-- STEP 11: View - Credit Summary
-- ============================================================================

DROP VIEW IF EXISTS public.user_credit_summary CASCADE;

CREATE OR REPLACE VIEW public.user_credit_summary AS
SELECT
  up.id as user_id,
  up.tier,
  COALESCE(q.credits, 0) as credits_remaining,
  COUNT(cp.id) FILTER (WHERE cp.payment_status = 'completed') as packages_purchased,
  SUM(cp.credits_purchased) FILTER (WHERE cp.payment_status = 'completed') as total_credits_purchased,
  MAX(cl.created_at) as last_transaction
FROM public.user_profiles up
LEFT JOIN public.user_quotas q ON up.id = q.user_id
LEFT JOIN public.credit_purchases cp ON up.id = cp.user_id
LEFT JOIN public.credit_ledger cl ON up.id = cl.user_id
GROUP BY up.id, up.tier, q.credits;

GRANT SELECT ON public.user_credit_summary TO authenticated;
