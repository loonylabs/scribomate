-- ============================================================================
-- MIGRATION 019: Legal Compliance - Consent Tables
--
-- Purpose: Add tables and columns required for German legal compliance
-- - Task 9: tos_acceptances table (§ 305 BGB - AGB consent logging)
-- - Task 10: credit_purchases withdrawal consent (§ 356 Abs. 5 BGB)
-- - Task 11: FK changes for data retention (Art. 17 Abs. 3 DSGVO)
--
-- Data Retention: 8 years per § 147 AO (as of 2025)
-- ============================================================================

-- ============================================================================
-- STEP 1: Create tos_acceptances table (Task 9)
-- IMPORTANT: KEIN CASCADE DELETE! Records müssen für Nachweis erhalten bleiben.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tos_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,                                    -- NULLABLE for SET NULL on user deletion!
  email_at_acceptance VARCHAR(255) NOT NULL,       -- Snapshot for identification after deletion!
  tos_version VARCHAR(50) NOT NULL,                -- e.g., "2025-12-10"
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address INET NOT NULL,                        -- REQUIRED for legal proof!
  user_agent TEXT,                                 -- Browser/Device info
  acceptance_method VARCHAR(50) DEFAULT 'checkbox',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT fk_tos_user FOREIGN KEY (user_id)
    REFERENCES public.user_profiles(id) ON DELETE SET NULL
);

-- Indices for email search (for legal disputes)
CREATE INDEX IF NOT EXISTS idx_tos_email ON public.tos_acceptances(email_at_acceptance);
-- IMPORTANT: Case-insensitive index for email search!
CREATE INDEX IF NOT EXISTS idx_tos_email_ci ON public.tos_acceptances(LOWER(email_at_acceptance));
CREATE INDEX IF NOT EXISTS idx_tos_user_id ON public.tos_acceptances(user_id);
CREATE INDEX IF NOT EXISTS idx_tos_accepted_at ON public.tos_acceptances(accepted_at);

-- RLS: Users can view their own acceptances, service role can insert
ALTER TABLE public.tos_acceptances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tos_acceptances_user_view" ON public.tos_acceptances;
CREATE POLICY "tos_acceptances_user_view"
  ON public.tos_acceptances FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "tos_acceptances_service_insert" ON public.tos_acceptances;
CREATE POLICY "tos_acceptances_service_insert"
  ON public.tos_acceptances FOR INSERT TO authenticated
  WITH CHECK (true);

-- ============================================================================
-- STEP 2: Modify credit_purchases for withdrawal consent (Task 10)
-- ============================================================================

-- Step 2.1: Make user_id nullable (REQUIRED for SET NULL!)
ALTER TABLE public.credit_purchases
  ALTER COLUMN user_id DROP NOT NULL;

-- Step 2.2: Change FK constraint to SET NULL instead of CASCADE
ALTER TABLE public.credit_purchases
  DROP CONSTRAINT IF EXISTS credit_purchases_user_id_fkey;

ALTER TABLE public.credit_purchases
  ADD CONSTRAINT credit_purchases_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- Step 2.3: Add email_at_purchase for identification after user deletion
ALTER TABLE public.credit_purchases
  ADD COLUMN IF NOT EXISTS email_at_purchase VARCHAR(255);

-- Step 2.4: Add withdrawal consent columns (§ 356 Abs. 5 BGB)
ALTER TABLE public.credit_purchases
  ADD COLUMN IF NOT EXISTS withdrawal_consent_given BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.credit_purchases
  ADD COLUMN IF NOT EXISTS withdrawal_consent_timestamp TIMESTAMPTZ;

ALTER TABLE public.credit_purchases
  ADD COLUMN IF NOT EXISTS withdrawal_consent_text TEXT;

-- Step 2.5: Add constraint for consent consistency
-- If consent given, timestamp must exist. If not given, timestamp must be null.
ALTER TABLE public.credit_purchases
  DROP CONSTRAINT IF EXISTS withdrawal_consent_consistency;

ALTER TABLE public.credit_purchases
  ADD CONSTRAINT withdrawal_consent_consistency
  CHECK (
    (withdrawal_consent_given = TRUE AND withdrawal_consent_timestamp IS NOT NULL)
    OR (withdrawal_consent_given = FALSE)
  );

-- Step 2.6: Indices for email search (for legal disputes)
CREATE INDEX IF NOT EXISTS idx_purchases_email ON public.credit_purchases(email_at_purchase);
CREATE INDEX IF NOT EXISTS idx_purchases_email_ci ON public.credit_purchases(LOWER(email_at_purchase));

-- ============================================================================
-- STEP 3: Modify credit_ledger FK for data retention (Task 11)
-- ============================================================================

-- Make user_id nullable
ALTER TABLE public.credit_ledger
  ALTER COLUMN user_id DROP NOT NULL;

-- Change FK to SET NULL
ALTER TABLE public.credit_ledger
  DROP CONSTRAINT IF EXISTS credit_ledger_user_id_fkey;

ALTER TABLE public.credit_ledger
  ADD CONSTRAINT credit_ledger_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- ============================================================================
-- STEP 4: Add deleted_at column to user_profiles for soft delete (Task 11)
-- ============================================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_user_profiles_deleted_at ON public.user_profiles(deleted_at);

-- ============================================================================
-- STEP 5: RPC - Record ToS Acceptance (Backend calls this)
-- ============================================================================

-- Note: Using CREATE OR REPLACE, no DROP needed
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
  -- Check if user already accepted this version
  SELECT id INTO v_acceptance_id
  FROM public.tos_acceptances
  WHERE user_id = p_user_id AND tos_version = p_tos_version
  LIMIT 1;

  IF v_acceptance_id IS NOT NULL THEN
    RETURN QUERY SELECT true, v_acceptance_id, 'Already accepted this version'::VARCHAR;
    RETURN;
  END IF;

  -- Record new acceptance
  INSERT INTO public.tos_acceptances (
    user_id, email_at_acceptance, tos_version, ip_address, user_agent, acceptance_method
  ) VALUES (
    p_user_id, p_email, p_tos_version, p_ip_address, p_user_agent, p_acceptance_method
  ) RETURNING id INTO v_acceptance_id;

  RETURN QUERY SELECT true, v_acceptance_id, 'ToS acceptance recorded'::VARCHAR;
END;
$$;

-- Grant execute to authenticated users (use regprocedure for type-safe lookup)
DO $$ BEGIN
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.record_tos_acceptance TO authenticated';
EXCEPTION WHEN undefined_function THEN
  RAISE NOTICE 'Function record_tos_acceptance not found for GRANT';
END $$;

-- ============================================================================
-- STEP 6: RPC - Record Credit Purchase with Withdrawal Consent (Enhanced)
-- ============================================================================

-- Note: Using CREATE OR REPLACE, no DROP needed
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
  -- Validate withdrawal consent for completed purchases
  IF p_payment_status = 'completed' AND NOT p_withdrawal_consent THEN
    RETURN QUERY SELECT false, NULL::UUID, 'Withdrawal consent required for purchase'::VARCHAR;
    RETURN;
  END IF;

  INSERT INTO public.credit_purchases (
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

-- Grant execute to authenticated users
DO $$ BEGIN
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.record_credit_purchase_with_consent TO authenticated';
EXCEPTION WHEN undefined_function THEN
  RAISE NOTICE 'Function record_credit_purchase_with_consent not found for GRANT';
END $$;

-- ============================================================================
-- STEP 7: RPC - Pseudonymize User Account (Task 11 - Account Deletion)
-- ============================================================================

-- Note: Using CREATE OR REPLACE, no DROP needed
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
  -- Get current email for logging
  SELECT email INTO v_email FROM public.user_profiles WHERE id = p_user_id;

  IF v_email IS NULL THEN
    RETURN QUERY SELECT false, 'User not found'::VARCHAR;
    RETURN;
  END IF;

  -- Step 1: Delete user data that CAN be deleted
  -- Note: user_sessions is managed by Supabase Auth (auth.sessions) - no public table exists
  DELETE FROM public.user_preferences WHERE user_id = p_user_id;
  -- Note: books, whiteboards etc. could be exported first or deleted here

  -- Step 2: Pseudonymize user_profiles (NOT delete!)
  UPDATE public.user_profiles
  SET
    email = 'deleted_' || p_user_id::TEXT || '@anonymized.local',
    display_name = NULL,
    avatar_url = NULL,
    deleted_at = NOW(),
    updated_at = NOW()
  WHERE id = p_user_id;

  -- Step 3: tos_acceptances and credit_purchases remain intact via SET NULL FK
  -- The email_at_acceptance and email_at_purchase fields preserve the email for legal purposes

  RETURN QUERY SELECT true, 'Account pseudonymized. Legal records retained.'::VARCHAR;
END;
$$;

-- Only service role should call this (via backend)
DO $$ BEGIN
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.pseudonymize_user_account TO service_role';
EXCEPTION WHEN undefined_function THEN
  RAISE NOTICE 'Function pseudonymize_user_account not found for GRANT';
END $$;

-- ============================================================================
-- STEP 8: RPC - Find Records by Email (for legal disputes)
-- ============================================================================

-- Note: Using CREATE OR REPLACE, no DROP needed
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
  -- Find ToS acceptances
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
  FROM public.tos_acceptances t
  WHERE LOWER(t.email_at_acceptance) = LOWER(p_email);

  -- Find credit purchases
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
  FROM public.credit_purchases cp
  WHERE LOWER(cp.email_at_purchase) = LOWER(p_email);
END;
$$;

-- Only service role should call this (admin tool for legal disputes)
DO $$ BEGIN
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.find_legal_records_by_email TO service_role';
EXCEPTION WHEN undefined_function THEN
  RAISE NOTICE 'Function find_legal_records_by_email not found for GRANT';
END $$;

-- ============================================================================
-- STEP 9: Backfill existing credit_purchases with email_at_purchase
-- ============================================================================

UPDATE public.credit_purchases cp
SET email_at_purchase = up.email
FROM public.user_profiles up
WHERE cp.user_id = up.id
  AND cp.email_at_purchase IS NULL;

-- ============================================================================
-- STEP 10: Comments for documentation
-- ============================================================================

COMMENT ON TABLE public.tos_acceptances IS
'Stores AGB/ToS acceptance records for § 305 BGB compliance. Records are retained for 8 years per § 147 AO (as of 2025). IP addresses are deleted after 6 months (see Migration 020).';

COMMENT ON COLUMN public.tos_acceptances.email_at_acceptance IS
'Email snapshot at acceptance time. Required for identification after user account deletion (GDPR Art. 17 Abs. 3).';

COMMENT ON COLUMN public.credit_purchases.email_at_purchase IS
'Email snapshot at purchase time. Required for identification after user account deletion (GDPR Art. 17 Abs. 3).';

COMMENT ON COLUMN public.credit_purchases.withdrawal_consent_given IS
'Withdrawal right waiver consent per § 356 Abs. 5 BGB. Must be freshly given for EACH purchase.';

COMMENT ON COLUMN public.credit_purchases.withdrawal_consent_text IS
'Exact checkbox text shown to user at consent time. Required for legal proof.';

COMMENT ON COLUMN public.user_profiles.deleted_at IS
'Timestamp when account was pseudonymized. Profile is kept for FK integrity with legal records.';

COMMENT ON FUNCTION public.pseudonymize_user_account IS
'Account deletion: Pseudonymizes personal data while retaining legal records (ToS acceptances, purchases) per Art. 17 Abs. 3 DSGVO.';
