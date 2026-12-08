'use client';

import { useEffect, useRef } from 'react';

interface UseAutoScrollToResultsProps {
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  isLoading: boolean;
  hasResults: boolean;
  resultsElementId: string;
  enabled?: boolean;
}

/**
 * Auto-scrolls to results section when AI generation completes
 *
 * Features:
 * - Triggers only when loading completes AND results exist
 * - Respects user scroll intent (skips if user scrolled within 2 seconds)
 * - Smooth scroll animation with breathing room offset
 *
 * @example
 * const scrollContainerRef = useRef<HTMLDivElement>(null);
 *
 * useAutoScrollToResults({
 *   scrollContainerRef,
 *   isLoading: isGenerating,
 *   hasResults: items.length > 0,
 *   resultsElementId: 'results-genre',
 *   enabled: true
 * });
 */
export const useAutoScrollToResults = ({
  scrollContainerRef,
  isLoading,
  hasResults,
  resultsElementId,
  enabled = true
}: UseAutoScrollToResultsProps) => {
  const prevLoadingRef = useRef(isLoading);
  const lastUserScrollRef = useRef<number>(0);

  // Track user scroll events to avoid interrupting manual scrolling
  useEffect(() => {
    if (!enabled) return;

    const container = scrollContainerRef.current;
    const handleUserScroll = () => {
      lastUserScrollRef.current = Date.now();
    };

    container?.addEventListener('scroll', handleUserScroll, { passive: true });
    return () => container?.removeEventListener('scroll', handleUserScroll);
  }, [enabled, scrollContainerRef]);

  // Auto-scroll when generation completes
  useEffect(() => {
    if (!enabled) return;

    const wasLoading = prevLoadingRef.current;
    const isNowLoaded = !isLoading;
    const shouldScroll = wasLoading && isNowLoaded && hasResults;

    if (shouldScroll) {
      // Check if user scrolled recently (within 2 seconds)
      const timeSinceUserScroll = Date.now() - lastUserScrollRef.current;
      const userIsScrolling = timeSinceUserScroll < 2000;

      if (!userIsScrolling) {
        // Wait for React to render results before scrolling
        setTimeout(() => {
          requestAnimationFrame(() => {
            const resultsElement = document.getElementById(resultsElementId);
            const scrollContainer = scrollContainerRef.current;

            if (resultsElement && scrollContainer) {
              const offsetTop = resultsElement.offsetTop - scrollContainer.offsetTop;
              scrollContainer.scrollTo({
                top: Math.max(0, offsetTop - 24), // 24px breathing room
                behavior: 'smooth'
              });
            }
          });
        }, 100); // 100ms delay for React to commit results to DOM
      }
    }

    prevLoadingRef.current = isLoading;
  }, [isLoading, hasResults, resultsElementId, enabled, scrollContainerRef]);
};
