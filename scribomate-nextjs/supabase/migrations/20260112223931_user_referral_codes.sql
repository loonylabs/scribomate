-- Migration: User Referral Codes System
-- Date: 2026-01-12
-- Description: Adds user-generated referral codes with credit rewards
--
-- Features:
-- 1. Users can create their own referral codes
-- 2. Referrers earn credits (not fiat) when their code is used
-- 3. First-purchase-only coupons (user refs always, admin configurable)
-- 4. Separate tracking from partner commissions (fiat)

-- ============================================================================
-- STEP 1: Extend bill_coupons table
-- ============================================================================

-- Add owner_user_id: User who created this referral code (NULL = admin-created)
ALTER TABLE public.bill_coupons
ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES public.auth_user_profiles(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.bill_coupons.owner_user_id IS
'User who created this referral code. NULL means admin-created coupon.';

-- Add is_first_purchase_only: Coupon only valid for users who never purchased before
ALTER TABLE public.bill_coupons
ADD COLUMN IF NOT EXISTS is_first_purchase_only BOOLEAN DEFAULT false;

COMMENT ON COLUMN public.bill_coupons.is_first_purchase_only IS
'When true, coupon can only be used by users who have never made a purchase.';

-- Add referrer_credit_percent: Percentage of purchased credits to reward referrer
ALTER TABLE public.bill_coupons
ADD COLUMN IF NOT EXISTS referrer_credit_percent NUMERIC(5,2);

COMMENT ON COLUMN public.bill_coupons.referrer_credit_percent IS
'Percentage of purchased credits to give referrer as bonus. Used for user referrals (credit rewards).';

-- Add constraint for referrer_credit_percent (0-100%) - idempotent
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'bill_coupons_referrer_credit_percent_check'
    ) THEN
        ALTER TABLE public.bill_coupons
        ADD CONSTRAINT bill_coupons_referrer_credit_percent_check
        CHECK (referrer_credit_percent IS NULL OR (referrer_credit_percent >= 0 AND referrer_credit_percent <= 100));
    END IF;
END $$;

-- Index for owner_user_id lookups
CREATE INDEX IF NOT EXISTS idx_bill_coupons_owner_user_id
ON public.bill_coupons(owner_user_id)
WHERE owner_user_id IS NOT NULL;

-- ============================================================================
-- STEP 2: Create bill_user_referral_rewards table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bill_user_referral_rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Who gets the credits
    referrer_user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,

    -- Which purchase triggered this reward
    purchase_id UUID NOT NULL REFERENCES public.bill_credit_purchases(id) ON DELETE CASCADE,

    -- Which coupon code was used
    coupon_id UUID NOT NULL REFERENCES public.bill_coupons(id) ON DELETE SET NULL,

    -- How many credits were earned
    credits_earned INTEGER NOT NULL CHECK (credits_earned > 0),

    -- Link to the ledger entry (for audit trail)
    ledger_id BIGINT REFERENCES public.bill_credit_ledger(id) ON DELETE SET NULL,

    -- Metadata
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Prevent duplicate rewards for same purchase
    CONSTRAINT bill_user_referral_rewards_unique_purchase UNIQUE (referrer_user_id, purchase_id)
);

ALTER TABLE public.bill_user_referral_rewards OWNER TO postgres;

COMMENT ON TABLE public.bill_user_referral_rewards IS
'Tracks credit rewards given to users for successful referrals. Separate from bill_commissions (fiat payouts for partners).';

-- Indexes for performance (idempotent)
CREATE INDEX IF NOT EXISTS idx_bill_user_referral_rewards_referrer
ON public.bill_user_referral_rewards(referrer_user_id);

CREATE INDEX IF NOT EXISTS idx_bill_user_referral_rewards_created
ON public.bill_user_referral_rewards(created_at DESC);

-- ============================================================================
-- STEP 3: RLS Policies for bill_user_referral_rewards
-- ============================================================================

ALTER TABLE public.bill_user_referral_rewards ENABLE ROW LEVEL SECURITY;

-- Users can only see their own rewards (idempotent)
DROP POLICY IF EXISTS "bill_user_referral_rewards_own_select" ON public.bill_user_referral_rewards;
CREATE POLICY "bill_user_referral_rewards_own_select"
ON public.bill_user_referral_rewards
FOR SELECT TO authenticated
USING (referrer_user_id = auth.uid());

-- Service role has full access (for backend operations) (idempotent)
DROP POLICY IF EXISTS "bill_user_referral_rewards_service_role" ON public.bill_user_referral_rewards;
CREATE POLICY "bill_user_referral_rewards_service_role"
ON public.bill_user_referral_rewards
TO service_role
USING (true)
WITH CHECK (true);

-- ============================================================================
-- STEP 4: Update validate_coupon function to check is_first_purchase_only
-- ============================================================================

-- Must drop first because we're adding new OUT parameters (owner_user_id, referrer_credit_percent)
DROP FUNCTION IF EXISTS public.validate_coupon(TEXT, UUID);

CREATE OR REPLACE FUNCTION public.validate_coupon(
    p_coupon_code TEXT,
    p_user_id UUID
) RETURNS TABLE(
    valid BOOLEAN,
    message VARCHAR,
    coupon_id UUID,
    coupon_type TEXT,
    credits_amount INTEGER,
    discount_percent NUMERIC,
    applicable_packages TEXT[],
    owner_user_id UUID,
    referrer_credit_percent NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_coupon RECORD;
    v_already_used BOOLEAN;
    v_has_previous_purchase BOOLEAN;
BEGIN
    -- Lock the coupon row to prevent race conditions
    SELECT c.* INTO v_coupon
    FROM public.bill_coupons c
    WHERE UPPER(c.code) = UPPER(p_coupon_code)
    FOR UPDATE NOWAIT;

    IF v_coupon IS NULL THEN
        RETURN QUERY SELECT false, 'Coupon code not found'::VARCHAR,
            NULL::UUID, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
        RETURN;
    END IF;

    IF NOT v_coupon.is_active THEN
        RETURN QUERY SELECT false, 'Coupon is inactive'::VARCHAR,
            v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
        RETURN;
    END IF;

    -- Check if user is trying to use their own referral code
    IF v_coupon.owner_user_id IS NOT NULL AND v_coupon.owner_user_id = p_user_id THEN
        RETURN QUERY SELECT false, 'You cannot use your own referral code'::VARCHAR,
            v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
        RETURN;
    END IF;

    IF v_coupon.restricted_to_user_id IS NOT NULL AND v_coupon.restricted_to_user_id != p_user_id THEN
        RETURN QUERY SELECT false, 'This coupon is restricted to another user'::VARCHAR,
            v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
        RETURN;
    END IF;

    IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW() THEN
        RETURN QUERY SELECT false, 'Coupon has expired'::VARCHAR,
            v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
        RETURN;
    END IF;

    IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
        RETURN QUERY SELECT false, 'Coupon usage limit reached'::VARCHAR,
            v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
        RETURN;
    END IF;

    -- Check if user already used this coupon
    SELECT EXISTS(
        SELECT 1 FROM public.bill_coupon_usages cu
        WHERE cu.coupon_id = v_coupon.id AND cu.user_id = p_user_id
    ) INTO v_already_used;

    IF v_already_used AND v_coupon.max_uses_per_user < 2 THEN
        RETURN QUERY SELECT false, 'You have already used this coupon'::VARCHAR,
            v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
        RETURN;
    END IF;

    -- NEW: Check is_first_purchase_only
    IF v_coupon.is_first_purchase_only THEN
        SELECT EXISTS(
            SELECT 1 FROM public.bill_credit_purchases cp
            WHERE cp.user_id = p_user_id
            AND cp.payment_status = 'completed'
        ) INTO v_has_previous_purchase;

        IF v_has_previous_purchase THEN
            RETURN QUERY SELECT false, 'This coupon is only valid for first-time purchases'::VARCHAR,
                v_coupon.id, NULL::TEXT, NULL::INT, NULL::NUMERIC, NULL::TEXT[], NULL::UUID, NULL::NUMERIC;
            RETURN;
        END IF;
    END IF;

    -- Coupon is valid
    RETURN QUERY SELECT true, 'Coupon is valid'::VARCHAR,
        v_coupon.id,
        v_coupon.coupon_type,
        v_coupon.fixed_credits_amount,
        v_coupon.discount_percent,
        v_coupon.applicable_packages,
        v_coupon.owner_user_id,
        v_coupon.referrer_credit_percent;
END;
$$;

ALTER FUNCTION public.validate_coupon(TEXT, UUID) OWNER TO postgres;

-- ============================================================================
-- STEP 5: Function to create user referral code
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_user_referral_code(
    p_user_id UUID,
    p_custom_code TEXT DEFAULT NULL,
    p_discount_percent NUMERIC DEFAULT 15,
    p_referrer_credit_percent NUMERIC DEFAULT 15
) RETURNS TABLE(
    success BOOLEAN,
    coupon_id UUID,
    code TEXT,
    message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_code TEXT;
    v_new_coupon_id UUID;
    v_user_exists BOOLEAN;
    v_existing_code_count INT;
BEGIN
    -- Verify user exists
    SELECT EXISTS(SELECT 1 FROM public.auth_user_profiles WHERE id = p_user_id) INTO v_user_exists;
    IF NOT v_user_exists THEN
        RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'User not found'::TEXT;
        RETURN;
    END IF;

    -- Check if user already has a referral code
    SELECT COUNT(*) INTO v_existing_code_count
    FROM public.bill_coupons
    WHERE owner_user_id = p_user_id AND is_active = true;

    IF v_existing_code_count > 0 THEN
        RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'You already have an active referral code'::TEXT;
        RETURN;
    END IF;

    -- Generate or validate custom code
    IF p_custom_code IS NOT NULL THEN
        v_code := UPPER(TRIM(p_custom_code));

        -- Validate format
        IF NOT v_code ~ '^[A-Z0-9]{4,20}$' THEN
            RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'Invalid code format. Use 4-20 alphanumeric characters.'::TEXT;
            RETURN;
        END IF;

        -- Check if code already exists (use alias to avoid ambiguity with return column)
        IF EXISTS(SELECT 1 FROM public.bill_coupons bc WHERE UPPER(bc.code) = v_code) THEN
            RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, 'This code is already taken'::TEXT;
            RETURN;
        END IF;
    ELSE
        -- Generate random code: REF + 8 random alphanumeric chars
        v_code := 'REF' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT || p_user_id::TEXT) FOR 8));

        -- Ensure uniqueness (use alias to avoid ambiguity with return column)
        WHILE EXISTS(SELECT 1 FROM public.bill_coupons bc WHERE bc.code = v_code) LOOP
            v_code := 'REF' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT || CLOCK_TIMESTAMP()::TEXT) FOR 8));
        END LOOP;
    END IF;

    -- Create the coupon
    INSERT INTO public.bill_coupons (
        code,
        coupon_type,
        discount_percent,
        max_uses,
        max_uses_per_user,
        is_active,
        owner_user_id,
        is_first_purchase_only,
        referrer_credit_percent,
        created_by,
        description
    ) VALUES (
        v_code,
        'percent_discount',
        p_discount_percent,
        NULL,  -- unlimited uses
        1,     -- but only once per user
        true,
        p_user_id,
        true,  -- User referral codes are always first-purchase-only
        p_referrer_credit_percent,
        p_user_id,
        'User referral code'
    )
    RETURNING id INTO v_new_coupon_id;

    RETURN QUERY SELECT true, v_new_coupon_id, v_code, 'Referral code created successfully'::TEXT;
END;
$$;

ALTER FUNCTION public.create_user_referral_code(UUID, TEXT, NUMERIC, NUMERIC) OWNER TO postgres;

-- ============================================================================
-- STEP 6: Function to process user referral reward
-- ============================================================================

CREATE OR REPLACE FUNCTION public.process_user_referral_reward(
    p_purchase_id UUID,
    p_coupon_id UUID
) RETURNS TABLE(
    success BOOLEAN,
    message TEXT,
    credits_rewarded INTEGER,
    referrer_user_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_coupon RECORD;
    v_purchase RECORD;
    v_credits_to_reward INTEGER;
    v_ledger_id BIGINT;
    v_reward_id UUID;
BEGIN
    -- Get coupon details
    SELECT * INTO v_coupon
    FROM public.bill_coupons
    WHERE id = p_coupon_id;

    IF v_coupon IS NULL THEN
        RETURN QUERY SELECT false, 'Coupon not found'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Check if this is a user referral code (has owner_user_id and referrer_credit_percent)
    IF v_coupon.owner_user_id IS NULL OR v_coupon.referrer_credit_percent IS NULL THEN
        RETURN QUERY SELECT false, 'Not a user referral code'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Get purchase details
    SELECT * INTO v_purchase
    FROM public.bill_credit_purchases
    WHERE id = p_purchase_id AND payment_status = 'completed';

    IF v_purchase IS NULL THEN
        RETURN QUERY SELECT false, 'Purchase not found or not completed'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Check if reward already given
    IF EXISTS(
        SELECT 1 FROM public.bill_user_referral_rewards
        WHERE purchase_id = p_purchase_id AND referrer_user_id = v_coupon.owner_user_id
    ) THEN
        RETURN QUERY SELECT false, 'Reward already processed'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Calculate credits to reward (percentage of purchased credits)
    v_credits_to_reward := ROUND(v_purchase.credits_purchased * (v_coupon.referrer_credit_percent / 100));

    IF v_credits_to_reward <= 0 THEN
        RETURN QUERY SELECT false, 'No credits to reward'::TEXT, NULL::INT, NULL::UUID;
        RETURN;
    END IF;

    -- Add credits to referrer using existing function
    -- This will create the ledger entry and update user quota
    SELECT l.ledger_id INTO v_ledger_id
    FROM public.add_credits_to_user(
        v_coupon.owner_user_id,
        v_credits_to_reward,
        'referral_bonus',
        NULL,
        jsonb_build_object(
            'purchase_id', p_purchase_id,
            'coupon_id', p_coupon_id,
            'referrer_credit_percent', v_coupon.referrer_credit_percent
        )
    ) l;

    -- Record the reward
    INSERT INTO public.bill_user_referral_rewards (
        referrer_user_id,
        purchase_id,
        coupon_id,
        credits_earned,
        ledger_id
    ) VALUES (
        v_coupon.owner_user_id,
        p_purchase_id,
        p_coupon_id,
        v_credits_to_reward,
        v_ledger_id
    )
    RETURNING id INTO v_reward_id;

    RETURN QUERY SELECT true, 'Referral reward processed'::TEXT, v_credits_to_reward, v_coupon.owner_user_id;
END;
$$;

ALTER FUNCTION public.process_user_referral_reward(UUID, UUID) OWNER TO postgres;

-- ============================================================================
-- STEP 7: Grant permissions
-- ============================================================================

GRANT ALL ON TABLE public.bill_user_referral_rewards TO anon;
GRANT ALL ON TABLE public.bill_user_referral_rewards TO authenticated;
GRANT ALL ON TABLE public.bill_user_referral_rewards TO service_role;

GRANT ALL ON FUNCTION public.create_user_referral_code(UUID, TEXT, NUMERIC, NUMERIC) TO anon;
GRANT ALL ON FUNCTION public.create_user_referral_code(UUID, TEXT, NUMERIC, NUMERIC) TO authenticated;
GRANT ALL ON FUNCTION public.create_user_referral_code(UUID, TEXT, NUMERIC, NUMERIC) TO service_role;

GRANT ALL ON FUNCTION public.process_user_referral_reward(UUID, UUID) TO anon;
GRANT ALL ON FUNCTION public.process_user_referral_reward(UUID, UUID) TO authenticated;
GRANT ALL ON FUNCTION public.process_user_referral_reward(UUID, UUID) TO service_role;

-- ============================================================================
-- STEP 8: Add 'referral_bonus' to ledger_type enum check (if not exists)
-- ============================================================================

-- Update the check constraint on bill_credit_ledger if it exists
-- Note: The existing system uses TEXT for ledger_type, so we just need to ensure
-- our new type is handled by the add_credits_to_user function (which it already is)

-- ============================================================================
-- DONE
-- ============================================================================
