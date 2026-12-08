/**
 * Email + password sign-in for local / self-hosted setups.
 *
 * Gated by the `passwordLogin` feature flag (NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN).
 * The hosted product only ever offered Google; this exists so a clone of the
 * repository can sign in with the seeded `e2e-*@scribomate.test` users (or any
 * user created in Supabase Studio) without registering a Google OAuth client.
 *
 * Why a second, non-persisting client:
 * a pending account has to be refused, and the refusal has to be visible. If the
 * sign-in ran on the app's own client, AuthContext would see SIGNED_IN at once —
 * ProfileButton swaps its LoginModal for the avatar and GlobalLoginModal closes
 * the dialog and redirects — and the form would be unmounted before it could
 * say why the user is signed out again. So the credentials are checked on a
 * throwaway client, the profile is read with that session, and only an account
 * the app will actually let in gets its session handed to the app client.
 *
 * This is not a security boundary: the password endpoint is reachable with the
 * public anon key whether or not this form renders, and the proxy enforces the
 * pending gate on every request regardless. It decides what the user is told.
 */

import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

export type PasswordSignInOutcome =
  | { kind: 'signed-in' }
  | { kind: 'invalid-credentials' }
  | { kind: 'email-not-confirmed' }
  | { kind: 'pending-approval' }
  | { kind: 'failed' };

interface SignInClients {
  /** Throwaway client: holds the session only while the account is checked. */
  probe: SupabaseClient;
  /** The app's browser client; receives the session once the account may enter. */
  app: SupabaseClient;
}

interface AccountProfile {
  account_status?: string | null;
  role?: string | null;
}

/**
 * Same rule as BetaGuard and the proxy's pending gate: admins and moderators
 * always enter, everyone else only once approved. A missing row counts as
 * pending, as it does in the proxy's `getAccountInfo`.
 */
export function isApprovedForApp(profile: AccountProfile | null): boolean {
  if (!profile) return false;
  if (profile.role === 'admin' || profile.role === 'moderator') return true;
  return profile.account_status === 'approved';
}

/**
 * Restrict a post-sign-in target to a path on this origin. `returnUrl` arrives
 * from the query string and sessionStorage, so an absolute or protocol-relative
 * value would turn the form into an open redirect.
 */
export function toSafeInternalPath(candidate: string | null | undefined): string {
  if (!candidate || !candidate.startsWith('/')) return '/';
  if (candidate.startsWith('//') || candidate.startsWith('/\\')) return '/';
  return candidate;
}

function classifySignInError(error: { code?: string; message?: string }): PasswordSignInOutcome {
  // Older GoTrue versions send no `code`; the message has been stable for years.
  if (error.code === 'invalid_credentials' || error.message === 'Invalid login credentials') {
    return { kind: 'invalid-credentials' };
  }
  if (error.code === 'email_not_confirmed') {
    return { kind: 'email-not-confirmed' };
  }
  return { kind: 'failed' };
}

export async function signInWithPasswordChecked(
  email: string,
  password: string,
  { probe, app }: SignInClients,
): Promise<PasswordSignInOutcome> {
  const { data, error } = await probe.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.session || !data.user) {
    return error ? classifySignInError(error) : { kind: 'failed' };
  }

  const { data: profile, error: profileError } = await probe
    .from('user_profiles')
    .select('account_status, role')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profileError || !isApprovedForApp(profile as AccountProfile | null)) {
    // Revoke the probe session server-side instead of leaving it to expire.
    // `local` ends this session only, not the user's other devices.
    await probe.auth.signOut({ scope: 'local' });
    return profileError ? { kind: 'failed' } : { kind: 'pending-approval' };
  }

  const { error: handoverError } = await app.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (handoverError) {
    await probe.auth.signOut({ scope: 'local' });
    return { kind: 'failed' };
  }

  // Do NOT sign the probe out after a successful hand-over: that would revoke
  // the refresh token the app client now owns. The probe keeps its copy in
  // memory only (persistSession: false) and never refreshes it.
  return { kind: 'signed-in' };
}

let probeClient: SupabaseClient | null = null;

/**
 * Lazily created, one per page: a second GoTrueClient on the same storage key
 * logs a "Multiple GoTrueClient instances" warning, and nothing about the probe
 * needs a fresh instance per attempt.
 */
export function getPasswordProbeClient(): SupabaseClient {
  if (!probeClient) {
    probeClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: 'scribomate-password-sign-in-probe',
        },
      },
    );
  }
  return probeClient;
}
