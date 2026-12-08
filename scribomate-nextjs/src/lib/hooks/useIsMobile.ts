'use client';

import { useSyncExternalStore } from 'react';
import { LAYOUT_CONFIG } from '@/lib/config/layout.config';

const MOBILE_MQL_QUERY = `(max-width: ${LAYOUT_CONFIG.mobileBreakpoint - 1}px)`;

let cachedMql: MediaQueryList | null = null;
function getMql(): MediaQueryList {
  if (!cachedMql) cachedMql = window.matchMedia(MOBILE_MQL_QUERY);
  return cachedMql;
}

function subscribe(callback: () => void) {
  const mql = getMql();
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

/**
 * SSR-safe hook: returns true when viewport is below the mobile breakpoint (lg / 1024px).
 * Uses useSyncExternalStore to avoid hydration mismatches.
 */
export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, () => getMql().matches, () => false);
}
