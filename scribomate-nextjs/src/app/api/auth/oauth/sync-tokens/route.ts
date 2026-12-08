/**
 * POST /api/auth/oauth/sync-tokens
 *
 * Syncs OAuth tokens from session to user_profiles (persistent storage).
 * Called after Google OAuth login to persist tokens for background workers.
 *
 * @since GDrive Token Persistence Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { saveUserTokens, hasGoogleDriveScope, type OAuthProvider } from '@/lib/services/oauth/oauthTokenStorage.service';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // 2. Get session with OAuth tokens
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return errors.unauthorized('No active session');
    }

    // 3. Determine OAuth provider
    const provider = session.user?.app_metadata?.provider as OAuthProvider | undefined;

    if (!provider || (provider !== 'google' && provider !== 'microsoft')) {
      return NextResponse.json(
        {
          success: false,
          message: 'Not an OAuth session or unsupported provider',
          provider,
        },
        { status: 400 }
      );
    }

    // 4. Check if session has provider tokens
    if (!session.provider_token) {
      logger.warn('[OAuth Token Sync] Session has no provider_token', {
        context: 'POST /api/auth/oauth/sync-tokens',
        metadata: { userId: user.id, provider },
      });

      return NextResponse.json(
        {
          success: false,
          message: 'Session has no OAuth tokens. Please re-login.',
        },
        { status: 400 }
      );
    }

    const providerToken = session.provider_token;
    const providerRefreshToken = session.provider_refresh_token;

    if (!providerRefreshToken) {
      logger.warn('[OAuth Token Sync] Session has no provider_refresh_token', {
        context: 'POST /api/auth/oauth/sync-tokens',
        metadata: { userId: user.id, provider },
      });

      return NextResponse.json(
        {
          success: false,
          message: 'Session has no refresh token. Please re-login.',
        },
        { status: 400 }
      );
    }

    // 5. Verify drive.file scope is present before saving — a token without
    //    this scope would cause every GDrive upload to fail silently.
    if (provider === 'google') {
      const hasDriveScope = await hasGoogleDriveScope(providerToken);
      if (!hasDriveScope) {
        logger.warn('[OAuth Token Sync] provider_token missing drive.file scope — not saving', {
          context: 'POST /api/auth/oauth/sync-tokens',
          metadata: { userId: user.id, provider },
        });
        return NextResponse.json(
          {
            success: false,
            code: 'INSUFFICIENT_SCOPE',
            message: 'Google token is missing drive.file scope. Please reconnect to grant Google Drive access.',
          },
          { status: 400 }
        );
      }
    }

    // 6. Save tokens to user_profiles
    await saveUserTokens(
      supabase,
      user.id,
      provider,
      providerToken,
      providerRefreshToken,
      // Default: 1 hour expiry (Google tokens typically expire in 1h)
      new Date(Date.now() + 3600 * 1000)
    );

    logger.info('[OAuth Token Sync] Tokens synced successfully', {
      context: 'POST /api/auth/oauth/sync-tokens',
      metadata: { userId: user.id, provider },
    });

    return NextResponse.json({
      success: true,
      message: 'OAuth tokens synced to persistent storage',
      provider,
    });
  } catch (error) {
    logger.error('[OAuth Token Sync] Failed', {
      context: 'POST /api/auth/oauth/sync-tokens',
      error: String(error),
    });

    return errors.internal('Failed to sync OAuth tokens');
  }
}
