/**
 * GET /api/auth/gdrive-token/health
 *
 * Active diagnostic endpoint for the GDrive OAuth token flow. Unlike
 * `/api/auth/gdrive-token` (which returns a fresh access-token for consumers),
 * this endpoint reports WHY the current session is/isn't healthy — intended
 * for debugging "user had to re-login after 1 hour" complaints.
 *
 * What it does:
 *   1. Read encrypted tokens from `user_profiles.oauth_tokens.google`
 *   2. Check local expiry vs. now
 *   3. If within 5 min of expiry → attempt refresh, report outcome
 *   4. Validate the resulting access-token against Google's `tokeninfo`
 *   5. Return structured diagnostic JSON + log every step server-side
 *
 * The response never includes actual token values — only status fields so
 * the client can tell the user what's wrong (or surface the Reconnect UI
 * proactively before the next API call hits).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getUserTokens,
  refreshUserTokens,
  OAuthRefreshError,
  validateTokenLive,
  hasGoogleDriveScope,
} from '@/lib/services/oauth/oauthTokenStorage.service';
import { logger } from '@/lib/logging';

type HealthStatus =
  | 'healthy'                  // token valid, no refresh needed
  | 'refreshed'                // refresh succeeded, token now valid
  | 'no-tokens'                // user has never connected GDrive
  | 'refresh-failed-recoverable' // refresh failed with a transient code
  | 'refresh-failed-permanent'   // invalid_grant — user must re-login
  | 'live-validation-failed'   // token alive locally but Google rejected
  | 'insufficient-scope';      // token valid but missing drive.file scope

interface HealthResponse {
  status: HealthStatus;
  /** True when the user can proceed without re-authenticating. */
  healthy: boolean;
  /** True when a reconnect UI should be shown to the user. */
  reconnectRequired: boolean;
  /** Local expiry timestamp from the DB row. */
  expiresAt: string | null;
  /** ms until local expiry (negative = already expired). */
  expiresInMs: number | null;
  /** True if a refresh attempt ran during this health-check. */
  refreshAttempted: boolean;
  /**
   * Token presence booleans — diagnostic only. Never leak the tokens
   * themselves. `hasRefreshToken=false` after a SIGNED_IN means the
   * original OAuth consent didn't return a refresh_token (wouldn't
   * survive a cold-boot) — most commonly because Google thinks the user
   * already consented this app and doesn't re-issue one without
   * `prompt=consent`.
   */
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  /** Google/OAuth error code if refresh failed (e.g. `invalid_grant`). */
  errorCode?: string;
  /** Human-readable diagnostic message. */
  message: string;
}

export async function GET(): Promise<NextResponse<HealthResponse>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      {
        status: 'no-tokens',
        healthy: false,
        reconnectRequired: true,
        expiresAt: null,
        expiresInMs: null,
        refreshAttempted: false,
        hasAccessToken: false,
        hasRefreshToken: false,
        message: 'Not authenticated — no Supabase session.',
      },
      { status: 401 }
    );
  }

  const tokens = await getUserTokens(supabase, user.id, 'google');

  if (!tokens) {
    logger.info('[GDriveHealth] No stored tokens for user', {
      context: 'GET /api/auth/gdrive-token/health',
      metadata: { userId: user.id, hasAccessToken: false, hasRefreshToken: false },
    });
    return NextResponse.json({
      status: 'no-tokens',
      healthy: false,
      reconnectRequired: true,
      expiresAt: null,
      expiresInMs: null,
      refreshAttempted: false,
      hasAccessToken: false,
      hasRefreshToken: false,
      message: 'No GDrive tokens stored for this user. Connect Google Drive to continue.',
    });
  }

  // Boolean presence — never the token values themselves. Surfaces
  // cases where only an access-token was saved (sync raced or Google
  // didn't return a refresh_token on the original consent).
  const hasAccessToken = !!tokens.accessToken;
  const hasRefreshToken = !!tokens.refreshToken;
  logger.debug('[GDriveHealth] Token presence', {
    context: 'GET /api/auth/gdrive-token/health',
    metadata: { userId: user.id, hasAccessToken, hasRefreshToken },
  });

  const now = Date.now();
  const expiresAt = tokens.expiresAt.getTime();
  const expiresInMs = expiresAt - now;
  const REFRESH_THRESHOLD_MS = 5 * 60 * 1000;

  // Fast path: token still valid, no refresh needed, just live-check it
  if (expiresInMs > REFRESH_THRESHOLD_MS) {
    const live = await validateTokenLive(tokens.accessToken, 'google');
    if (live) {
      const hasDriveScope = await hasGoogleDriveScope(tokens.accessToken);
      if (!hasDriveScope) {
        logger.warn('[GDriveHealth] Token valid but missing drive.file scope', {
          context: 'GET /api/auth/gdrive-token/health',
          metadata: { userId: user.id },
        });
        return NextResponse.json({
          status: 'insufficient-scope',
          healthy: false,
          reconnectRequired: true,
          expiresAt: tokens.expiresAt.toISOString(),
          expiresInMs,
          refreshAttempted: false,
          hasAccessToken,
          hasRefreshToken,
          message: 'Google Drive permission not granted. Please reconnect Google to allow file access.',
        });
      }
      logger.debug('[GDriveHealth] Token valid + live-check OK', {
        context: 'GET /api/auth/gdrive-token/health',
        metadata: { userId: user.id, expiresInMs, hasAccessToken, hasRefreshToken },
      });
      return NextResponse.json({
        status: 'healthy',
        healthy: true,
        reconnectRequired: false,
        expiresAt: tokens.expiresAt.toISOString(),
        expiresInMs,
        refreshAttempted: false,
        hasAccessToken,
        hasRefreshToken,
        message: `Token valid for another ${Math.round(expiresInMs / 60000)} minute(s).`,
      });
    }
    // Locally-valid but Google rejected — fall through to refresh
    logger.warn('[GDriveHealth] Token locally valid but Google rejected it — forcing refresh', {
      context: 'GET /api/auth/gdrive-token/health',
      metadata: { userId: user.id, expiresInMs },
    });
  } else {
    logger.info('[GDriveHealth] Token near expiry — refreshing proactively', {
      context: 'GET /api/auth/gdrive-token/health',
      metadata: { userId: user.id, expiresInMs },
    });
  }

  // Refresh path
  try {
    const newAccessToken = await refreshUserTokens(supabase, user.id, 'google');
    if (!newAccessToken) {
      logger.warn('[GDriveHealth] Refresh returned null — no known OAuth error but refresh failed', {
        context: 'GET /api/auth/gdrive-token/health',
        metadata: { userId: user.id },
      });
      return NextResponse.json({
        status: 'refresh-failed-recoverable',
        healthy: false,
        reconnectRequired: true,
        expiresAt: tokens.expiresAt.toISOString(),
        expiresInMs,
        refreshAttempted: true,
        hasAccessToken,
        hasRefreshToken,
        message: 'Refresh failed without a specific error — please reconnect to continue.',
      });
    }

    const liveAfterRefresh = await validateTokenLive(newAccessToken, 'google');
    if (!liveAfterRefresh) {
      logger.error('[GDriveHealth] Refreshed token failed live validation', {
        context: 'GET /api/auth/gdrive-token/health',
        metadata: { userId: user.id, hasAccessToken, hasRefreshToken },
      });
      return NextResponse.json({
        status: 'live-validation-failed',
        healthy: false,
        reconnectRequired: true,
        expiresAt: tokens.expiresAt.toISOString(),
        expiresInMs,
        refreshAttempted: true,
        hasAccessToken,
        hasRefreshToken,
        message: 'Google rejected the refreshed access token — please reconnect.',
      });
    }

    const hasDriveScopeAfterRefresh = await hasGoogleDriveScope(newAccessToken);
    if (!hasDriveScopeAfterRefresh) {
      logger.warn('[GDriveHealth] Refreshed token missing drive.file scope', {
        context: 'GET /api/auth/gdrive-token/health',
        metadata: { userId: user.id },
      });
      return NextResponse.json({
        status: 'insufficient-scope',
        healthy: false,
        reconnectRequired: true,
        expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
        expiresInMs: 3600 * 1000,
        refreshAttempted: true,
        hasAccessToken: true,
        hasRefreshToken,
        message: 'Google Drive permission not granted. Please reconnect Google to allow file access.',
      });
    }

    logger.info('[GDriveHealth] Refresh succeeded', {
      context: 'GET /api/auth/gdrive-token/health',
      metadata: { userId: user.id, hasAccessToken, hasRefreshToken },
    });
    return NextResponse.json({
      status: 'refreshed',
      healthy: true,
      reconnectRequired: false,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      expiresInMs: 3600 * 1000,
      refreshAttempted: true,
      hasAccessToken: true,
      hasRefreshToken,
      message: 'Refresh-token is valid, access-token refreshed successfully.',
    });
  } catch (err) {
    const isPermanent = err instanceof OAuthRefreshError && err.isPermanent();
    const errorCode = err instanceof OAuthRefreshError ? err.code : 'unknown';
    const errorMessage = err instanceof Error ? err.message : String(err);

    logger.error('[GDriveHealth] Refresh threw', {
      context: 'GET /api/auth/gdrive-token/health',
      metadata: { userId: user.id, errorCode, isPermanent, hasAccessToken, hasRefreshToken },
      error: errorMessage,
    });

    return NextResponse.json({
      status: isPermanent ? 'refresh-failed-permanent' : 'refresh-failed-recoverable',
      healthy: false,
      reconnectRequired: true,
      expiresAt: tokens.expiresAt.toISOString(),
      expiresInMs,
      refreshAttempted: true,
      hasAccessToken,
      hasRefreshToken,
      errorCode,
      message: isPermanent
        ? `Refresh-token is no longer valid (${errorCode}). You must reconnect — this happens when: the OAuth app is in GCP "Testing" mode (7-day expiry), you hit the 50-token-per-app limit, or access was revoked.`
        : `Refresh failed with code "${errorCode}". Retry may succeed; if persistent, reconnect.`,
    });
  }
}
