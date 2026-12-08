-- Migration: Add delete_auth_user RPC function
-- Bypasses GoTrue Admin API for auth user deletion
-- Required because Supabase CLI v2.x changed JWT signing (HS256 → EdDSA),
-- making auth.admin.deleteUser() fail on local dev with 403.
-- This function works with any key format via PostgREST RPC.

CREATE OR REPLACE FUNCTION public.delete_auth_user(target_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM auth.users WHERE id = target_user_id;
END;
$$;

-- Revoke public access, only service_role can call this
REVOKE ALL ON FUNCTION public.delete_auth_user(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_auth_user(UUID) FROM anon;
REVOKE ALL ON FUNCTION public.delete_auth_user(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.delete_auth_user(UUID) TO service_role;
