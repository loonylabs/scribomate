-- New accounts are approved on sign-up.
--
-- `account_status` defaulted to 'pending' because the beta ran as a whitelist:
-- people signed up, and an admin let them in one by one. At public launch that
-- becomes a trap rather than a gate — a customer can pay for credits and then
-- sit in a waiting room until someone notices. The purchase succeeds, the
-- credits are granted, and the service is unusable.
--
-- Only the default changes. The gate itself stays wired up (proxy.ts checks the
-- status server-side, BetaGuard in the UI, and /admin/beta-users can still move
-- an account either way), so a single account can still be held back if there
-- is ever a reason to. What goes away is that this is the default answer for
-- everyone who registers.
--
-- No existing rows are touched: production holds four accounts and all four are
-- already approved (verified 2026-08-01). Nothing to backfill.
--
-- To reinstate the whitelist: set the default back to 'pending'.

ALTER TABLE public.user_profiles
  ALTER COLUMN account_status SET DEFAULT 'approved';

COMMENT ON COLUMN public.user_profiles.account_status IS
  'Access status: approved (default since launch) or pending. The beta whitelist '
  'used ''pending'' as the default; it is now reserved for holding an individual '
  'account back. Managed by admins via /admin/beta-users.';
