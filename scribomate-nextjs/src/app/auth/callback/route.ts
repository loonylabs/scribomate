import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import type { NextRequest } from 'next/server';
import { logger } from '@/lib/logging';
import { getAdminClient } from '@/lib/supabase/admin';

/**
 * Auth Callback Handler
 * Exchanges the OAuth code for a session (server-side)
 * This is needed because client-side code exchange can fail in private browsing
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/';

  // Use consistent app URL to avoid localhost/127.0.0.1 cookie domain issues
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || origin;

  logger.debug('Received callback', { context: 'Auth Callback', metadata: { codePresent: !!code } });
  logger.debug('Request origin and appUrl', { context: 'Auth Callback', metadata: { origin, appUrl } });
  logger.debug('All cookies', { context: 'Auth Callback', metadata: { cookies: request.cookies.getAll().map(c => c.name) } });

  // Prepare the redirect response - use appUrl for consistent domain
  const redirectUrl = new URL(next, appUrl);
  let response = NextResponse.redirect(redirectUrl);

  if (code) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              logger.debug('Setting cookie', { context: 'Auth Callback', metadata: { name, options } });
              // Set cookie on the redirect response
              response.cookies.set(name, value, options);
            });
          },
        },
      }
    );

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.session) {
      logger.info('Session established', { context: 'Auth Callback', metadata: { email: data.session.user.email } });

      // Sync UI-locale (cookie) → `user_profiles.preferred_locale` ONLY on
      // first OAuth sign-up. The hand_new_user trigger only fires for email
      // sign-up (where preferred_locale comes from user_metadata); for OAuth
      // we backfill here.
      //
      // CRITICAL: must NOT overwrite an existing preference on every login.
      // A returning user with a stale `i18nextLng=de` cookie (from a public
      // computer or earlier visit) would otherwise have their saved EN
      // preference reset on every OAuth-login. Guard via `created_at` —
      // only update if the profile row was created within the last 60s
      // (= still in the sign-up flow window).
      const cookieLocale = request.cookies.get('i18nextLng')?.value
        ?.toLowerCase().slice(0, 2);
      if (cookieLocale === 'de' || cookieLocale === 'en') {
        try {
          const adminClient = getAdminClient();
          const sixtySecondsAgo = new Date(Date.now() - 60_000).toISOString();
          const { data: updated } = await adminClient
            .from('user_profiles')
            .update({ preferred_locale: cookieLocale })
            .eq('id', data.session.user.id)
            .gte('created_at', sixtySecondsAgo)
            .select('id');
          if (updated && updated.length > 0) {
            logger.info('Synced preferred_locale on first OAuth sign-up', {
              context: 'Auth Callback',
              metadata: { userId: data.session.user.id, locale: cookieLocale },
            });
          }
        } catch (err) {
          logger.warn('Failed to sync preferred_locale on OAuth callback', {
            context: 'Auth Callback',
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      return response;
    }

    logger.error('Error exchanging code', { context: 'Auth Callback', error: error?.message });
  }

  // If there's an error or no code, redirect to login with error
  return NextResponse.redirect(new URL('/login?error=auth_callback_error', appUrl));
}
