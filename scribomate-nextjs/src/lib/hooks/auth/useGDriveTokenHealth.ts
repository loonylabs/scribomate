/**
 * useGDriveTokenHealth Hook
 *
 * Proactively probes the GDrive OAuth token flow shortly after the app
 * mounts, so users learn about expired refresh-tokens before they hit the
 * first asset fetch. Results are logged to the browser console in a
 * structured form that makes "why did I have to re-login?" a quick grep.
 *
 * Calls `GET /api/auth/gdrive-token/health`. The endpoint:
 *   - returns `healthy: true` when the access-token is live or just refreshed
 *   - returns `reconnectRequired: true` with an `errorCode` when the refresh-
 *     token itself is no longer usable (Google invalidated it, GCP Testing-
 *     mode 7-day expiry, max-50-token cap, user revocation)
 *
 * When `reconnectRequired` comes back, the hook flips the global
 * `setGoogleAuthRequired(true)` signal — same hook the media components use
 * — so the `GoogleDriveReconnectBanner` appears immediately without waiting
 * for an image/audio fetch to fail.
 *
 * @since GDrive Token Health Diagnostics
 */

'use client';

import { useEffect, useRef } from 'react';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
interface HealthResponse {
  status: string;
  healthy: boolean;
  reconnectRequired: boolean;
  expiresAt: string | null;
  expiresInMs: number | null;
  refreshAttempted: boolean;
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  errorCode?: string;
  message: string;
}

/**
 * Probe the GDrive token flow once shortly after mount. Intended to run
 * alongside `useOAuthTokenSync` — if that hook ran a sync on SIGNED_IN,
 * wait briefly so this check sees the fresh row in the DB.
 *
 * @param setGoogleAuthRequired — forwarded from `AuthContext`; lets us
 *   surface the reconnect banner proactively.
 */
export function useGDriveTokenHealth(
  setGoogleAuthRequired?: (required: boolean) => void,
): void {
  const hasRun = useRef(false);

  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;

    // Small delay so `useOAuthTokenSync` can finish persisting fresh tokens
    // after an INITIAL_SESSION/SIGNED_IN event. Not a hard requirement —
    // the check reads from the DB, so worst case is a stale read that
    // reports `no-tokens` → user ignores, next mount catches up.
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch('/api/auth/gdrive-token/health');
        // 401 = not authenticated (no Supabase session). Silently skip —
        // the login flow handles that.
        if (res.status === 401) return;
        const body: HealthResponse = await res.json();

        if (body.healthy) {
          console.info('[GDriveHealth]', body.status, '—', body.message, {
            expiresInMs: body.expiresInMs,
            refreshAttempted: body.refreshAttempted,
            hasAccessToken: body.hasAccessToken,
            hasRefreshToken: body.hasRefreshToken,
          });
          logger.debug('[GDriveHealth] ok', {
            context: 'useGDriveTokenHealth',
            metadata: { status: body.status, expiresInMs: body.expiresInMs },
          });
          return;
        }

        console.warn(
          '[GDriveHealth] Unhealthy — user must reconnect.',
          body.errorCode ? `Error code: ${body.errorCode}.` : '',
          body.message,
          {
            hasAccessToken: body.hasAccessToken,
            hasRefreshToken: body.hasRefreshToken,
          },
        );
        logger.warn('[GDriveHealth] Unhealthy — triggering reconnect UI', {
          context: 'useGDriveTokenHealth',
          metadata: {
            status: body.status,
            errorCode: body.errorCode,
            refreshAttempted: body.refreshAttempted,
            hasAccessToken: body.hasAccessToken,
            hasRefreshToken: body.hasRefreshToken,
          },
        });

        if (body.reconnectRequired) {
          setGoogleAuthRequired?.(true);
        }
      } catch (err) {
        // Network error or the endpoint itself blew up. Don't flip the
        // reconnect UI based on a network hiccup — the next media fetch
        // will surface any real auth problem.
        console.warn('[GDriveHealth] probe failed', err);
        logger.warn('[GDriveHealth] probe error', {
          context: 'useGDriveTokenHealth',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [setGoogleAuthRequired]);
}
