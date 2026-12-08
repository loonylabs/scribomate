'use client';

/**
 * useSessionCount — increments a localStorage counter once per browser
 * session (= per tab-open). Used by the install banner to wait for the
 * 2nd session before showing.
 *
 * "Session" boundary = sessionStorage clears (tab close). We track an
 * `sessionMarker` in sessionStorage to ensure we count each new session
 * exactly once even if React Strict-Mode double-invokes effects.
 */

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'pwa-install-session-count';
const SESSION_MARKER = 'pwa-install-session-counted';

export function useSessionCount(): number {
  const [count, setCount] = useState<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const prev = parseInt(localStorage.getItem(STORAGE_KEY) ?? '0', 10) || 0;

    if (!sessionStorage.getItem(SESSION_MARKER)) {
      const next = Math.min(prev + 1, 99);
      localStorage.setItem(STORAGE_KEY, String(next));
      sessionStorage.setItem(SESSION_MARKER, '1');
      setCount(next);
    } else {
      setCount(prev);
    }
  }, []);

  return count;
}
