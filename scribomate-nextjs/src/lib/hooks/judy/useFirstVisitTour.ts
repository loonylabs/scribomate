/**
 * useFirstVisitTour - Triggers first-visit tours on page mount
 *
 * Checks the Judy cache to determine if this is the user's first visit
 * to a feature, and triggers the appropriate tour if so.
 *
 * Usage:
 * ```tsx
 * // In a feature page component
 * useFirstVisitTour('whiteboard');
 * ```
 */

import { useEffect, useRef } from 'react';
import { logger } from '@/lib/logging';
import { useJudyOptional } from '@/lib/contexts/JudyContext';
import { useAuth } from '@/lib/contexts/AuthContext';
import { getCacheEntry } from '@/lib/judy';
import type { JudyFeature } from '@/lib/judy';

/**
 * Map feature names to their tour rule IDs
 */
const FEATURE_TO_TOUR_RULE: Record<JudyFeature, string> = {
  whiteboard: 'whiteboardFirstVisit',
  'book-creator': 'bookCreatorFirstVisit',
  'section-creator': '',
  'mode-type-selection': 'modeSelectionFirstVisit',
};

interface UseFirstVisitTourOptions {
  /** Delay before checking/triggering tour (default: 1000ms) */
  delay?: number;
  /** Whether to enable the hook (default: true) */
  enabled?: boolean;
}

/**
 * Hook to trigger first-visit tours
 *
 * @param feature - The feature to check for first visit
 * @param options - Configuration options
 */
export function useFirstVisitTour(
  feature: JudyFeature,
  options: UseFirstVisitTourOptions = {}
): void {
  const { delay = 1000, enabled = true } = options;
  const judy = useJudyOptional();
  const { user } = useAuth();
  // Track if we've started checking (to prevent duplicate API calls)
  const isCheckingRef = useRef(false);

  useEffect(() => {
    // Skip if disabled or dependencies not ready
    if (!enabled || !user || !judy) {
      logger.debug('Skipping first visit check', { context: 'useFirstVisitTour', metadata: { feature, enabled, hasUser: !!user, hasJudy: !!judy } });
      return;
    }

    // Get the tour rule ID for this feature
    const tourRuleId = FEATURE_TO_TOUR_RULE[feature];
    if (!tourRuleId) {
      logger.debug('No tour rule for feature', { context: 'useFirstVisitTour', metadata: { feature } });
      return;
    }

    // Prevent duplicate checks during async operations
    if (isCheckingRef.current) {
      logger.debug('Already checking, skipping', { context: 'useFirstVisitTour', metadata: { feature } });
      return;
    }

    const checkFirstVisit = async () => {
      // Double-check we're not already checking
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;

      try {
        logger.debug('Checking first visit', { context: 'useFirstVisitTour', metadata: { feature } });

        // Check if tour has already been shown
        const cacheEntry = await getCacheEntry(user.id, tourRuleId);
        logger.debug('Cache entry retrieved', { context: 'useFirstVisitTour', metadata: { feature, cacheEntry } });

        // If no cache entry or call_count is 0, this is a first visit
        const isFirstVisit = !cacheEntry || cacheEntry.call_count === 0;

        if (isFirstVisit) {
          logger.debug('First visit detected, triggering tour', { context: 'useFirstVisitTour', metadata: { feature } });

          // Trigger the tour via checkRules with pageVisit trigger
          // The trigger ensures only pageVisit rules are evaluated (not error rules, etc.)
          await judy.checkRules({
            feature,
            isFirstVisit: true,
            trigger: 'pageVisit',
          });
        } else {
          logger.debug('Tour already shown, skipping', { context: 'useFirstVisitTour', metadata: { feature } });
        }
      } catch (error) {
        logger.error('Error checking first visit', { context: 'useFirstVisitTour', error: String(error) });
        // Reset so we can retry on next mount
        isCheckingRef.current = false;
      }
    };

    // Delay the check to let the page settle
    const timeoutId = setTimeout(checkFirstVisit, delay);

    return () => {
      clearTimeout(timeoutId);
      // Note: We don't reset isCheckingRef here because if the effect is
      // cleaning up due to unmount, we want to start fresh on next mount.
      // React will create a new ref instance for each component instance.
    };
  }, [user, judy, feature, delay, enabled]);
}

export default useFirstVisitTour;
