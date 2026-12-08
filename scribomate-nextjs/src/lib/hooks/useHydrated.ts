'use client';

/**
 * useHydrated hook - SSR hydration safety
 * Returns false during SSR and initial hydration, true after client mount.
 * Use this to prevent hydration mismatches with client-side-only values.
 */

import { useState, useEffect } from 'react';

/**
 * Hook that returns true only after the component has hydrated on the client.
 * Useful for rendering content that depends on client-side values like:
 * - localStorage
 * - Browser language detection
 * - Date/time formatting
 * - Random values
 *
 * @returns boolean - false during SSR/hydration, true after mount
 */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  return hydrated;
}

export default useHydrated;
