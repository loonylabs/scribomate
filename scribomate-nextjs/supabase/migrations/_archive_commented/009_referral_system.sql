-- ============================================================================
-- MIGRATION 009: Referral Partner & Commission System + User Roles
-- Date: 2025-12-29
--
-- Adds affiliate/referral partner capabilities to the existing coupon system:
-- - bill_referral_partners: Influencer/affiliate accounts
-- - bill_commissions: Tracks earned commissions per purchase
-- - Extends bill_coupons with referrer_id for attribution
--
-- Also adds role-based access control:
-- - role column in auth_user_profiles for admin/moderator access
-- ============================================================================

-- ============================================================================
-- SECTION 0: USER ROLES (RBAC)
-- ============================================================================

-- Add role column to auth_user_profiles
ALTER TABLE public.auth_user_profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'moderator', 'admin'));

-- Index for role-based queries
CREATE INDEX IF NOT EXISTS idx_auth_user_profiles_role
  ON public.auth_user_profiles(role) WHERE role != 'user';

COMMENT ON COLUMN public.auth_user_profiles.role IS
  'User role for access control: user (default), moderator, admin';

-- ============================================================================
-- SECTION 1: REFERRAL PARTNERS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bill_referral_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Link to user account (REQUIRED - partners must be registered users)
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,

  -- Partner identification (denormalized from user profile for convenience)
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,

  -- Commission settings
  default_commission_percent NUMERIC(5,2) NOT NULL DEFAULT 10.00
    CHECK (default_commission_percent >= 0 AND default_commission_percent <= 50),

  -- Payout information
  payout_method TEXT DEFAULT 'bank_transfer'
    CHECK (payout_method IN ('bank_transfer', 'paypal', 'stripe_connect', 'lemon_squeezy')),
  payout_details JSONB DEFAULT '{}'::JSONB,

  -- Financials
  total_earned NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  pending_balance NUMERIC(12,2) GENERATED ALWAYS AS (total_earned - total_paid) STORED,

  -- Status
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'suspended', 'terminated')),

  -- Metadata
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES public.auth_user_profiles(id),

  -- Lemon Squeezy Affiliate Integration
  ls_affiliate_id TEXT UNIQUE,
  ls_affiliate_token TEXT,
  ls_commission_percent NUMERIC(5,2),
  ls_synced_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_bill_referral_partners_email
  ON public.bill_referral_partners(email);
CREATE INDEX IF NOT EXISTS idx_bill_referral_partners_status
  ON public.bill_referral_partners(status) WHERE status = 'approved';
DROP INDEX IF EXISTS idx_bill_referral_partners_user_id;
CREATE INDEX idx_bill_referral_partners_user_id
  ON public.bill_referral_partners(user_id);

-- Lemon Squeezy columns (ADD IF NOT EXISTS for existing tables)
ALTER TABLE public.bill_referral_partners
  ADD COLUMN IF NOT EXISTS ls_affiliate_id TEXT UNIQUE;
ALTER TABLE public.bill_referral_partners
  ADD COLUMN IF NOT EXISTS ls_affiliate_token TEXT;
ALTER TABLE public.bill_referral_partners
  ADD COLUMN IF NOT EXISTS ls_commission_percent NUMERIC(5,2);
ALTER TABLE public.bill_referral_partners
  ADD COLUMN IF NOT EXISTS ls_synced_at TIMESTAMPTZ;

-- Update payout_method CHECK constraint to include 'lemon_squeezy'
-- (Drop old constraint if exists, then add new one)
DO $$
BEGIN
  -- Find and drop the existing check constraint for payout_method
  IF EXISTS (
    SELECT 1 FROM information_schema.check_constraints
    WHERE constraint_name LIKE '%payout_method%'
  ) THEN
    EXECUTE (
      SELECT 'ALTER TABLE public.bill_referral_partners DROP CONSTRAINT ' || constraint_name
      FROM information_schema.check_constraints
      WHERE constraint_name LIKE '%payout_method%'
      LIMIT 1
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Ignore if constraint doesn't exist
  NULL;
END $$;

-- Add new constraint with lemon_squeezy option
ALTER TABLE public.bill_referral_partners
  DROP CONSTRAINT IF EXISTS bill_referral_partners_payout_method_check;
ALTER TABLE public.bill_referral_partners
  ADD CONSTRAINT bill_referral_partners_payout_method_check
  CHECK (payout_method IN ('bank_transfer', 'paypal', 'stripe_connect', 'lemon_squeezy'));

CREATE INDEX IF NOT EXISTS idx_bill_referral_partners_ls_affiliate_id
  ON public.bill_referral_partners(ls_affiliate_id) WHERE ls_affiliate_id IS NOT NULL;

-- Fix bill_coupons.created_by FK constraint (was missing ON DELETE SET NULL)
-- This prevents blocking user profile deletion when user deletes account
ALTER TABLE public.bill_coupons
  DROP CONSTRAINT IF EXISTS bill_coupons_created_by_fkey;
ALTER TABLE public.bill_coupons
  ADD CONSTRAINT bill_coupons_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.auth_user_profiles(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.bill_referral_partners.ls_affiliate_id IS
  'Lemon Squeezy Affiliate ID (from affiliate_created webhook)';
COMMENT ON COLUMN public.bill_referral_partners.ls_affiliate_token IS
  'Lemon Squeezy Affiliate Token (referral code, synced with coupon code)';
COMMENT ON COLUMN public.bill_referral_partners.ls_commission_percent IS
  'Commission rate set in Lemon Squeezy (synced from internal rate)';
COMMENT ON COLUMN public.bill_referral_partners.ls_synced_at IS
  'Last sync timestamp with Lemon Squeezy';

-- RLS: Admin only (service_role can manage, no direct user access)
ALTER TABLE public.bill_referral_partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bill_referral_partners_service_role" ON public.bill_referral_partners;
CREATE POLICY "bill_referral_partners_service_role"
  ON public.bill_referral_partners FOR ALL
  TO service_role USING (true) WITH CHECK (true);

-- Partners can view their own record if linked to user_id
DROP POLICY IF EXISTS "bill_referral_partners_own_select" ON public.bill_referral_partners;
CREATE POLICY "bill_referral_partners_own_select"
  ON public.bill_referral_partners FOR SELECT
  TO authenticated USING (user_id = auth.uid());

-- ============================================================================
-- SECTION 2: EXTEND COUPONS TABLE WITH REFERRER
-- ============================================================================

-- Add referrer_id to link coupons to partners
ALTER TABLE public.bill_coupons
  ADD COLUMN IF NOT EXISTS referrer_id UUID REFERENCES public.bill_referral_partners(id) ON DELETE SET NULL;

-- Add commission override (allows per-coupon commission rates)
ALTER TABLE public.bill_coupons
  ADD COLUMN IF NOT EXISTS commission_percent NUMERIC(5,2)
    CHECK (commission_percent IS NULL OR (commission_percent >= 0 AND commission_percent <= 50));

-- Index for finding coupons by referrer
CREATE INDEX IF NOT EXISTS idx_bill_coupons_referrer_id
  ON public.bill_coupons(referrer_id) WHERE referrer_id IS NOT NULL;

COMMENT ON COLUMN public.bill_coupons.referrer_id IS
  'Links coupon to referral partner for commission tracking';
COMMENT ON COLUMN public.bill_coupons.commission_percent IS
  'Override commission rate for this specific coupon (uses partner default if NULL)';

-- ============================================================================
-- SECTION 3: COMMISSIONS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bill_commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Relationships
  partner_id UUID NOT NULL REFERENCES public.bill_referral_partners(id) ON DELETE CASCADE,
  purchase_id UUID NOT NULL REFERENCES public.bill_credit_purchases(id) ON DELETE CASCADE,
  coupon_id UUID REFERENCES public.bill_coupons(id) ON DELETE SET NULL,

  -- Commission details
  purchase_amount_cents INT NOT NULL,
  commission_percent NUMERIC(5,2) NOT NULL,
  commission_amount_cents INT NOT NULL,

  -- Status workflow: pending -> approved -> paid
  -- Or: pending -> rejected
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),

  -- Payout tracking
  payout_id UUID,
  paid_at TIMESTAMPTZ,

  -- Audit
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Prevent duplicate commissions per purchase
  UNIQUE(partner_id, purchase_id)
);

CREATE INDEX IF NOT EXISTS idx_bill_commissions_partner_id
  ON public.bill_commissions(partner_id);
CREATE INDEX IF NOT EXISTS idx_bill_commissions_purchase_id
  ON public.bill_commissions(purchase_id);
CREATE INDEX IF NOT EXISTS idx_bill_commissions_status
  ON public.bill_commissions(status);
CREATE INDEX IF NOT EXISTS idx_bill_commissions_pending
  ON public.bill_commissions(partner_id, status) WHERE status IN ('pending', 'approved');

-- RLS: Service role manages, partners can view their own
ALTER TABLE public.bill_commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bill_commissions_service_role" ON public.bill_commissions;
CREATE POLICY "bill_commissions_service_role"
  ON public.bill_commissions FOR ALL
  TO service_role USING (true) WITH CHECK (true);

-- Partners can view commissions linked to their partner record
DROP POLICY IF EXISTS "bill_commissions_partner_select" ON public.bill_commissions;
CREATE POLICY "bill_commissions_partner_select"
  ON public.bill_commissions FOR SELECT
  TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.bill_referral_partners rp
      WHERE rp.id = partner_id AND rp.user_id = auth.uid()
    )
  );

-- ============================================================================
-- SECTION 4: PAYOUTS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bill_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Relationship
  partner_id UUID NOT NULL REFERENCES public.bill_referral_partners(id) ON DELETE CASCADE,

  -- Payout details
  amount_cents INT NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'USD',

  -- Payment method used
  payout_method TEXT NOT NULL,
  payout_reference TEXT, -- External payment reference (bank transfer ID, PayPal transaction, etc.)

  -- Status
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),

  -- Audit
  processed_by UUID REFERENCES public.auth_user_profiles(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_bill_payouts_partner_id
  ON public.bill_payouts(partner_id);
CREATE INDEX IF NOT EXISTS idx_bill_payouts_status
  ON public.bill_payouts(status);

-- RLS: Service role manages, partners can view their own
ALTER TABLE public.bill_payouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bill_payouts_service_role" ON public.bill_payouts;
CREATE POLICY "bill_payouts_service_role"
  ON public.bill_payouts FOR ALL
  TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "bill_payouts_partner_select" ON public.bill_payouts;
CREATE POLICY "bill_payouts_partner_select"
  ON public.bill_payouts FOR SELECT
  TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.bill_referral_partners rp
      WHERE rp.id = partner_id AND rp.user_id = auth.uid()
    )
  );

-- ============================================================================
-- SECTION 5: FUNCTIONS
-- ============================================================================

-- 5.1 Calculate and record commission for a purchase
CREATE OR REPLACE FUNCTION public.record_referral_commission(
  p_purchase_id UUID,
  p_coupon_id UUID
)
RETURNS TABLE (
  success BOOLEAN,
  commission_id UUID,
  commission_amount_cents INT,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon RECORD;
  v_partner RECORD;
  v_purchase RECORD;
  v_commission_percent NUMERIC(5,2);
  v_commission_amount INT;
  v_commission_id UUID;
BEGIN
  -- Get coupon with referrer info
  SELECT c.*, c.referrer_id, c.commission_percent as coupon_commission
  INTO v_coupon
  FROM public.bill_coupons c
  WHERE c.id = p_coupon_id;

  -- No coupon or no referrer linked
  IF v_coupon IS NULL OR v_coupon.referrer_id IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'No referrer linked to coupon'::TEXT;
    RETURN;
  END IF;

  -- Get partner
  SELECT * INTO v_partner
  FROM public.bill_referral_partners
  WHERE id = v_coupon.referrer_id AND status = 'approved';

  IF v_partner IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Partner not found or not approved'::TEXT;
    RETURN;
  END IF;

  -- Get purchase
  SELECT * INTO v_purchase
  FROM public.bill_credit_purchases
  WHERE id = p_purchase_id AND payment_status = 'completed';

  IF v_purchase IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Purchase not found or not completed'::TEXT;
    RETURN;
  END IF;

  -- Check if commission already exists
  IF EXISTS (SELECT 1 FROM public.bill_commissions WHERE purchase_id = p_purchase_id) THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Commission already recorded for this purchase'::TEXT;
    RETURN;
  END IF;

  -- Determine commission rate (coupon override > partner default)
  v_commission_percent := COALESCE(v_coupon.coupon_commission, v_partner.default_commission_percent);

  -- Calculate commission amount
  v_commission_amount := ROUND(v_purchase.price_cents * (v_commission_percent / 100));

  -- Skip if no commission to pay
  IF v_commission_amount <= 0 THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 'Commission amount is zero'::TEXT;
    RETURN;
  END IF;

  -- Record commission
  INSERT INTO public.bill_commissions (
    partner_id,
    purchase_id,
    coupon_id,
    purchase_amount_cents,
    commission_percent,
    commission_amount_cents,
    status
  ) VALUES (
    v_partner.id,
    p_purchase_id,
    p_coupon_id,
    v_purchase.price_cents,
    v_commission_percent,
    v_commission_amount,
    'pending'
  ) RETURNING id INTO v_commission_id;

  -- Update partner total_earned
  UPDATE public.bill_referral_partners
  SET total_earned = total_earned + (v_commission_amount / 100.0),
      updated_at = NOW()
  WHERE id = v_partner.id;

  RETURN QUERY SELECT true, v_commission_id, v_commission_amount,
    format('Commission of %s cents recorded for partner %s', v_commission_amount, v_partner.name)::TEXT;
END;
$$;

-- 5.2 Get partner statistics
CREATE OR REPLACE FUNCTION public.get_partner_statistics(p_partner_id UUID)
RETURNS TABLE (
  total_referrals BIGINT,
  total_earned NUMERIC,
  total_paid NUMERIC,
  pending_balance NUMERIC,
  pending_commissions BIGINT,
  approved_commissions BIGINT,
  active_coupons BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.bill_commissions WHERE partner_id = p_partner_id) as total_referrals,
    rp.total_earned,
    rp.total_paid,
    rp.pending_balance,
    (SELECT COUNT(*) FROM public.bill_commissions WHERE partner_id = p_partner_id AND status = 'pending') as pending_commissions,
    (SELECT COUNT(*) FROM public.bill_commissions WHERE partner_id = p_partner_id AND status = 'approved') as approved_commissions,
    (SELECT COUNT(*) FROM public.bill_coupons WHERE referrer_id = p_partner_id AND is_active = true) as active_coupons
  FROM public.bill_referral_partners rp
  WHERE rp.id = p_partner_id;
END;
$$;

-- 5.3 Process payout (mark commissions as paid)
CREATE OR REPLACE FUNCTION public.process_partner_payout(
  p_partner_id UUID,
  p_payout_method TEXT,
  p_payout_reference TEXT,
  p_processed_by UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  success BOOLEAN,
  payout_id UUID,
  amount_cents INT,
  commissions_paid BIGINT,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_amount INT;
  v_payout_id UUID;
  v_commission_count BIGINT;
BEGIN
  -- Calculate total approved commissions
  SELECT COALESCE(SUM(commission_amount_cents), 0), COUNT(*)
  INTO v_total_amount, v_commission_count
  FROM public.bill_commissions
  WHERE partner_id = p_partner_id AND status = 'approved';

  IF v_total_amount <= 0 THEN
    RETURN QUERY SELECT false, NULL::UUID, 0, 0::BIGINT, 'No approved commissions to pay'::TEXT;
    RETURN;
  END IF;

  -- Create payout record
  INSERT INTO public.bill_payouts (
    partner_id,
    amount_cents,
    payout_method,
    payout_reference,
    status,
    processed_by,
    notes,
    processed_at
  ) VALUES (
    p_partner_id,
    v_total_amount,
    p_payout_method,
    p_payout_reference,
    'completed',
    p_processed_by,
    p_notes,
    NOW()
  ) RETURNING id INTO v_payout_id;

  -- Mark commissions as paid
  UPDATE public.bill_commissions
  SET status = 'paid',
      payout_id = v_payout_id,
      paid_at = NOW(),
      updated_at = NOW()
  WHERE partner_id = p_partner_id AND status = 'approved';

  -- Update partner totals
  UPDATE public.bill_referral_partners
  SET total_paid = total_paid + (v_total_amount / 100.0),
      updated_at = NOW()
  WHERE id = p_partner_id;

  RETURN QUERY SELECT true, v_payout_id, v_total_amount, v_commission_count,
    format('Payout of %s cents processed for %s commissions', v_total_amount, v_commission_count)::TEXT;
END;
$$;

-- 5.4 Create referral coupon for partner
CREATE OR REPLACE FUNCTION public.create_referral_coupon(
  p_partner_id UUID,
  p_coupon_code TEXT,
  p_discount_percent NUMERIC DEFAULT 10,
  p_commission_percent NUMERIC DEFAULT NULL,
  p_description TEXT DEFAULT NULL
)
RETURNS TABLE (
  success BOOLEAN,
  coupon_id UUID,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_partner RECORD;
  v_coupon_id UUID;
BEGIN
  -- Verify partner exists and is approved
  SELECT * INTO v_partner
  FROM public.bill_referral_partners
  WHERE id = p_partner_id AND status = 'approved';

  IF v_partner IS NULL THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Partner not found or not approved'::TEXT;
    RETURN;
  END IF;

  -- Check if code already exists
  IF EXISTS (SELECT 1 FROM public.bill_coupons WHERE UPPER(code) = UPPER(p_coupon_code)) THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Coupon code already exists'::TEXT;
    RETURN;
  END IF;

  -- Create coupon
  INSERT INTO public.bill_coupons (
    code,
    coupon_type,
    discount_percent,
    referrer_id,
    commission_percent,
    is_active,
    description,
    created_by
  ) VALUES (
    UPPER(p_coupon_code),
    'percent_discount',
    p_discount_percent,
    p_partner_id,
    p_commission_percent,
    true,
    COALESCE(p_description, format('Referral coupon for %s', v_partner.name)),
    v_partner.user_id
  ) RETURNING id INTO v_coupon_id;

  RETURN QUERY SELECT true, v_coupon_id, 'Referral coupon created successfully'::TEXT;
END;
$$;

-- ============================================================================
-- SECTION 6: TRIGGERS
-- ============================================================================

-- Updated_at trigger for new tables
DROP TRIGGER IF EXISTS update_bill_referral_partners_timestamp ON public.bill_referral_partners;
CREATE TRIGGER update_bill_referral_partners_timestamp
  BEFORE UPDATE ON public.bill_referral_partners
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_bill_commissions_timestamp ON public.bill_commissions;
CREATE TRIGGER update_bill_commissions_timestamp
  BEFORE UPDATE ON public.bill_commissions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- SECTION 7: VIEWS
-- ============================================================================

-- Partner dashboard view
CREATE OR REPLACE VIEW public.bill_partner_dashboard
WITH (security_invoker=true)
AS
SELECT
  rp.id as partner_id,
  rp.name,
  rp.email,
  rp.status,
  rp.default_commission_percent,
  rp.total_earned,
  rp.total_paid,
  rp.pending_balance,
  (SELECT COUNT(*) FROM public.bill_coupons c WHERE c.referrer_id = rp.id AND c.is_active = true) as active_coupons,
  (SELECT COUNT(*) FROM public.bill_commissions cm WHERE cm.partner_id = rp.id) as total_conversions,
  (SELECT COUNT(*) FROM public.bill_commissions cm WHERE cm.partner_id = rp.id AND cm.status = 'pending') as pending_commissions,
  rp.created_at
FROM public.bill_referral_partners rp;

COMMENT ON VIEW public.bill_partner_dashboard IS
  'Partner dashboard summary - SECURITY INVOKER respects RLS';

-- ============================================================================
-- SECTION 8: GRANTS
-- ============================================================================

-- Service role full access
GRANT ALL ON public.bill_referral_partners TO service_role;
GRANT ALL ON public.bill_commissions TO service_role;
GRANT ALL ON public.bill_payouts TO service_role;

-- Authenticated users can read their own partner data (via RLS)
GRANT SELECT ON public.bill_referral_partners TO authenticated;
GRANT SELECT ON public.bill_commissions TO authenticated;
GRANT SELECT ON public.bill_payouts TO authenticated;
GRANT SELECT ON public.bill_partner_dashboard TO authenticated;

-- Function grants
GRANT EXECUTE ON FUNCTION public.record_referral_commission(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_partner_statistics(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_partner_payout(UUID, TEXT, TEXT, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_referral_coupon(UUID, TEXT, NUMERIC, NUMERIC, TEXT) TO service_role;

-- Fix: validate_coupon needs service_role access (PurchaseService uses admin client)
-- Original function defined in 001_squashed_baseline.sql, only granted to authenticated
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, UUID) TO service_role;

-- Fix: validate_coupon has ambiguous column references (PostgreSQL error 42702)
-- The RETURNS TABLE columns (coupon_id) conflict with table column names in bill_coupon_usages
-- Solution: Add table alias 'cu' to disambiguate column references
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

  -- Fixed: Use table alias 'cu' to disambiguate coupon_id and user_id columns
  SELECT EXISTS(
    SELECT 1 FROM public.bill_coupon_usages cu
    WHERE cu.coupon_id = v_coupon.id AND cu.user_id = p_user_id
  ) INTO v_already_used;

  IF v_already_used AND v_coupon.max_uses_per_user < 2 THEN
    RETURN QUERY SELECT false, 'You have already used this coupon'::VARCHAR, v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[];
    RETURN;
  END IF;

  RETURN QUERY SELECT true, 'Coupon is valid'::VARCHAR, v_coupon.id, v_coupon.coupon_type,
    v_coupon.fixed_credits_amount, v_coupon.discount_percent, v_coupon.applicable_packages;
END;
$$;

-- Re-apply grants after function recreation
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, UUID) TO service_role;

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
--
-- Tables created (3):
--   - bill_referral_partners (affiliate/influencer accounts)
--   - bill_commissions (tracks earned commissions)
--   - bill_payouts (tracks payouts to partners)
--
-- Tables modified (2):
--   - auth_user_profiles (added role column for RBAC)
--   - bill_coupons (added referrer_id, commission_percent)
--
-- Lemon Squeezy Integration columns (bill_referral_partners):
--   - ls_affiliate_id (TEXT, UNIQUE) - LS Affiliate ID from webhook
--   - ls_affiliate_token (TEXT) - Referral code in LS (synced with coupon)
--   - ls_commission_percent (NUMERIC) - Commission rate set in LS
--   - ls_synced_at (TIMESTAMPTZ) - Last sync timestamp
--
-- Functions created (4):
--   - record_referral_commission
--   - get_partner_statistics
--   - process_partner_payout
--   - create_referral_coupon
--
-- Views created (1):
--   - bill_partner_dashboard
--
-- Roles available:
--   - 'user' (default) - Standard user access
--   - 'moderator' - Future: limited admin capabilities
--   - 'admin' - Full admin access to /admin routes
--
-- ============================================================================
