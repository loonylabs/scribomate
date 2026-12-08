'use client';

import { isFeatureEnabled, type FeatureFlag } from '@/lib/config/featureFlags';

/**
 * Hook to check if a feature flag is enabled (client-side)
 *
 * @param flag - The feature flag to check
 * @returns true if the feature is enabled, false otherwise
 *
 * @example
 * const isPublicBooksEnabled = useFeatureFlag('publicBooks');
 * if (!isPublicBooksEnabled) return null;
 *
 * @example
 * // Conditional rendering
 * {useFeatureFlag('publicBooks') && <PublicBooksSection />}
 */
export function useFeatureFlag(flag: FeatureFlag): boolean {
  return isFeatureEnabled(flag);
}
