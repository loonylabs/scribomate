'use client';

import { useEffect, useState } from 'react';

/**
 * useMediaQuery - subscribes to a CSS media query and returns true when it matches.
 *
 * SSR-safe: returns false on the server (initial render), then updates on the client.
 *
 * Example:
 *   const isMobile = useMediaQuery('(max-width: 767px)');
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);

    update();

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener('change', update);
    }
    // Fallback for very old browsers
    mql.addListener(update);
    return () => mql.removeListener(update);
  }, [query]);

  return matches;
}
