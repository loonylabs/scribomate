/**
 * Central fetch wrapper for all internal API calls against `/api/*`.
 *
 * Responsibilities:
 *   1. Reads the `X-Min-Client-Version` response header and compares it with
 *      the build-time-injected `APP_VERSION`. If the client is older: triggers
 *      `forceUpdateBus`, which shows the ForceUpdateModal.
 *   2. Otherwise transparently identical to `fetch` — same signature, same return.
 *
 * Do NOT use for external domains (Supabase Storage, Google APIs etc.) —
 * they send no version headers of ours and the check would be noise.
 *
 * An ESLint rule (eslint.config.mjs) blocks new bare `fetch('/api/...')`
 * calls and enforces `apiFetch`.
 */

import { APP_VERSION, isVersionAtLeast } from '@/lib/config/version.config';
import { forceUpdateBus } from '@/lib/api/forceUpdateBus';
import { gdriveReconnectBus } from '@/lib/api/gdriveReconnectBus';
import { noteFetchFailure } from '@/lib/hooks/pwa/useOnlineStatus';
import { isFetchNetworkError } from '@/lib/hooks/pwa/handleOfflineFetchError';

export interface ApiFetchOptions extends RequestInit {
  /**
   * Skips the version check. Only for edge cases such as telemetry pings
   * or health checks that must not trigger the modal.
   */
  skipVersionCheck?: boolean;
}

export async function apiFetch(
  input: RequestInfo | URL,
  init?: ApiFetchOptions,
): Promise<Response> {
  const skipVersionCheck = init?.skipVersionCheck === true;
  // Stay transparent to `fetch`: if no init is given, pass no second arg to
  // fetch either (otherwise test mocks that assert exactly one argument via
  // toHaveBeenCalledWith break).
  let response: Response;
  try {
    response = init === undefined ? await fetch(input) : await fetch(input, init);
  } catch (err) {
    // Network-level failure → flip online-status store to offline. This is
    // the only reliable signal we have on Android where navigator.onLine
    // can report true even when no fetch reaches the server (captive
    // portals, WiFi-without-internet, mobile dead-spot).
    if (isFetchNetworkError(err)) {
      noteFetchFailure();
    }
    throw err;
  }

  // NOTE: we intentionally do NOT call noteFetchSuccess() here. A 2xx
  // response can come from the Service Worker cache while the device is
  // still offline (NetworkFirst falls back to cache on timeout). Counting
  // that as "online" caused a false-positive "Verbindung wiederhergestellt"
  // ("connection restored") toast whenever the SW served a stale-but-cached API hit during an
  // outage. Recovery is driven exclusively by the window 'online' event
  // (browser-level connectivity signal) — see useOnlineStatus.ts.

  if (!skipVersionCheck) {
    // Defensive: some test mocks return a Response-like object without a
    // `headers` field. In that case: no check, no crash.
    const minRequired = response.headers?.get?.('X-Min-Client-Version') ?? null;
    if (minRequired && !isVersionAtLeast(APP_VERSION, minRequired)) {
      forceUpdateBus.trigger();
    }
  }

  // Central Google Drive reconnect trigger: every export route that detects an
  // unusable GDrive token (`errors.gdriveReconnectRequired()`) sets this
  // header. The bus shows the `GDriveReconnectModal` globally — without any
  // individual export caller having to know about it.
  if (response.headers?.get?.('X-GDrive-Reconnect') === 'required') {
    gdriveReconnectBus.trigger();
  }

  return response;
}
