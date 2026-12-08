-- ============================================================================
-- Migration: Fix duplicate record_tos_acceptance functions
-- ============================================================================
-- PostgREST error PGRST203: Could not choose between two overloaded functions
-- with similar signatures (text vs character varying parameters).
--
-- Solution: Drop the older uuid-returning version, keep the TABLE-returning one.
-- ============================================================================

-- Drop the older function that returns just UUID
DROP FUNCTION IF EXISTS public.record_tos_acceptance(
  p_user_id uuid,
  p_email text,
  p_tos_version text,
  p_ip_address inet,
  p_user_agent text,
  p_acceptance_method text
);

-- Recreate the single correct version with consistent parameter types
DROP FUNCTION IF EXISTS public.record_tos_acceptance(
  p_user_id uuid,
  p_email character varying,
  p_tos_version character varying,
  p_ip_address inet,
  p_user_agent text,
  p_acceptance_method character varying
);

CREATE OR REPLACE FUNCTION public.record_tos_acceptance(
  p_user_id uuid,
  p_email text,
  p_tos_version text,
  p_ip_address inet,
  p_user_agent text DEFAULT NULL,
  p_acceptance_method text DEFAULT 'checkbox'
)
RETURNS TABLE(success boolean, acceptance_id uuid, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_acceptance_id UUID;
BEGIN
  -- Check if already accepted this version
  SELECT id INTO v_acceptance_id
  FROM public.aud_tos_acceptances
  WHERE user_id = p_user_id AND tos_version = p_tos_version
  LIMIT 1;

  IF v_acceptance_id IS NOT NULL THEN
    RETURN QUERY SELECT true, v_acceptance_id, 'Already accepted this version'::text;
    RETURN;
  END IF;

  -- Record new acceptance
  INSERT INTO public.aud_tos_acceptances (
    user_id, email_at_acceptance, tos_version, ip_address, user_agent, acceptance_method
  ) VALUES (
    p_user_id, p_email, p_tos_version, p_ip_address, p_user_agent, p_acceptance_method
  ) RETURNING id INTO v_acceptance_id;

  RETURN QUERY SELECT true, v_acceptance_id, 'ToS acceptance recorded'::text;
END;
$$;

-- Grant execute to necessary roles
GRANT EXECUTE ON FUNCTION public.record_tos_acceptance(uuid, text, text, inet, text, text) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.record_tos_acceptance IS
'Records ToS acceptance for a user. Returns success status, acceptance ID, and message. Idempotent - returns existing acceptance if already recorded.';
