'use client';

/**
 * ServiceWorkerRegister — registers the @serwist/next-generated /sw.js once
 * on first client mount. Production only (Serwist's plugin no-ops the file
 * in dev).
 *
 * Renders nothing. Mount once in the root layout so coverage spans marketing
 * + app routes — the SW scope is `/`.
 */

import { useEffect } from 'react';

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    // Dev mode: actively unregister any leftover production service worker.
    // Without this, a SW registered during a prior `npm run build && npm start`
    // stays in the browser and serves stale HTML on subsequent `npm run dev`
    // sessions — leading to hard-to-diagnose hydration mismatches (className
    // / text deltas where the server output is actually correct, but the SW
    // delivered an older snapshot).
    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker.getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => { /* silent — best-effort cleanup */ });
      return;
    }

    // Idempotent: navigator.serviceWorker.register is a no-op when an
    // identical script+scope is already registered, so we can safely call
    // it again on every reconnect.
    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Silent — SW failures shouldn't surface to the user. App still works
        // as a regular web app.
      });
    };

    // Defer initial register until idle to avoid contending with first paint.
    if ('requestIdleCallback' in window) {
      (window as Window & { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(register);
    } else {
      setTimeout(register, 1000);
    }

    // Reconnect-retry: if the cold-start register call failed (no SW will
    // install when the app is first opened offline), the original mount-only
    // effect never tried again — leaving the session without a SW until the
    // next full app reload. Hooking `online` re-runs the register call as
    // soon as the device regains connectivity. Idempotent when a SW is
    // already in place.
    window.addEventListener('online', register);
    return () => window.removeEventListener('online', register);
  }, []);

  return null;
}
