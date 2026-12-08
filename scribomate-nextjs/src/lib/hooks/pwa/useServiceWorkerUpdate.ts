'use client';

/**
 * useServiceWorkerUpdate — listens for "new SW version installed and
 * waiting" lifecycle events. Returns `{ updateReady, applyUpdate }` for
 * the AppUpdateBanner to render the banner + trigger user-controlled
 * activation.
 *
 * Lifecycle (Serwist / Workbox underneath):
 *   1. New SW registered → enters 'installing' state
 *   2. Install completes → enters 'waiting' state (because the old SW
 *      is still controlling the page; skipWaiting=false in src/sw.ts).
 *   3. We detect 'waiting' via registration.waiting + 'updatefound' event,
 *      set updateReady = true.
 *   4. User clicks "Aktualisieren" in the banner → applyUpdate() sends
 *      SKIP_WAITING to the SW + reloads the page.
 *   5. New SW takes over (skipWaiting handler in sw.ts) → fresh assets.
 *
 * Production-only — no-op in dev (Serwist plugin disabled there).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

interface UseServiceWorkerUpdateResult {
  updateReady: boolean;
  applyUpdate: () => void;
}

// Updates that show up within this window after app-mount are treated as
// "user just reopened the app" and auto-applied. Later updates are assumed
// to arrive mid-session and surface the banner instead.
const FRESH_MOUNT_WINDOW_MS = 5_000;

export function useServiceWorkerUpdate(): UseServiceWorkerUpdateResult {
  const [updateReady, setUpdateReady] = useState<boolean>(false);
  const [waitingRegistration, setWaitingRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const mountedAtRef = useRef<number>(0);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') return;

    mountedAtRef.current = Date.now();
    let cancelled = false;

    const markUpdateReady = (registration: ServiceWorkerRegistration) => {
      if (cancelled) return;
      setWaitingRegistration(registration);
      setUpdateReady(true);
    };

    const autoApply = (registration: ServiceWorkerRegistration) => {
      // Smart-update: roll out the new version without the banner click.
      // The controllerchange listener below catches the takeover + reloads.
      if (cancelled) return;
      registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
    };

    const isFreshMount = () =>
      Date.now() - mountedAtRef.current < FRESH_MOUNT_WINDOW_MS;

    const handleRegistration = (registration: ServiceWorkerRegistration) => {
      // Case 1 — a SW is already waiting at mount (installed in a prior
      // session). Always auto-apply: the user just reopened the app.
      if (registration.waiting) {
        autoApply(registration);
        return;
      }
      // Case 2 — a new SW is installing right now. If we're still inside
      // the fresh-mount window (= app just opened, user not mid-session),
      // auto-apply when it reaches the 'installed' state. After the window
      // closes (user has been working) we fall back to the banner so the
      // session isn't surprise-reloaded.
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            if (isFreshMount()) {
              autoApply(registration);
            } else {
              markUpdateReady(registration);
            }
          }
        });
      });
    };

    navigator.serviceWorker.ready
      .then(handleRegistration)
      .catch(() => {
        // Silent — SW failures shouldn't surface; app still works.
      });

    // Reload once the new SW takes control (after applyUpdate's skipWaiting
    // → controllerchange fires).
    let hasReloaded = false;
    const handleControllerChange = () => {
      if (hasReloaded) return;
      hasReloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (waitingRegistration?.waiting) {
      waitingRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      // Fallback — no waiting worker tracked, just reload to pick up fresh assets.
      window.location.reload();
    }
  }, [waitingRegistration]);

  return { updateReady, applyUpdate };
}
