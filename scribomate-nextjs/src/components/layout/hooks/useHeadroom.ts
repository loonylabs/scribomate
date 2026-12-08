'use client';

// src/components/layout/hooks/useHeadroom.ts
/**
 * Hook for "headroom" pattern: sticky header that hides on scroll-down
 * and reappears immediately on scroll-up (like iOS Safari toolbar).
 *
 * Usage:
 *   const { isVisible, show } = useHeadroom({ scrollRef });
 *
 * Returns isVisible=true initially and whenever user scrolls up.
 * Returns isVisible=false after scrolling down past the threshold.
 * Call show() to imperatively force visibility (e.g. after sending a message).
 */

import { useState, useEffect, useCallback, useRef, RefObject } from 'react';

export interface UseHeadroomOptions {
  /** Ref to the scroll container element */
  scrollRef: RefObject<HTMLElement | null>;
  /** Minimum scroll delta (px) before hiding. Prevents jitter. Default: 10 */
  hideThreshold?: number;
  /** Minimum scroll delta (px) before showing. Default: 5 (very responsive) */
  showThreshold?: number;
  /** Disable the headroom behavior (always visible). Default: false */
  disabled?: boolean;
}

export interface UseHeadroomResult {
  /** Whether the headroom element should be visible */
  isVisible: boolean;
  /** Current scroll direction: 'up' | 'down' | null (ref, no re-render) */
  scrollDirection: 'up' | 'down' | null;
  /** Imperatively force the headroom element to be visible */
  show: () => void;
}

export function useHeadroom({
  scrollRef,
  hideThreshold = 10,
  showThreshold = 5,
  disabled = false,
}: UseHeadroomOptions): UseHeadroomResult {
  const [isVisible, setIsVisible] = useState(true);
  const scrollDirectionRef = useRef<'up' | 'down' | null>(null);
  const lastScrollTop = useRef(0);
  const lastDirection = useRef<'up' | 'down' | null>(null);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const currentScrollTop = el.scrollTop;
    const delta = currentScrollTop - lastScrollTop.current;

    // At the top: always show
    if (currentScrollTop <= 0) {
      setIsVisible(true);
      scrollDirectionRef.current = null;
      lastDirection.current = null;
      lastScrollTop.current = 0;
      return;
    }

    // Detect direction change and reset anchor to prevent delta accumulation across reversals
    const currentDirection = delta > 0 ? 'down' : delta < 0 ? 'up' : lastDirection.current;
    if (currentDirection !== lastDirection.current && lastDirection.current !== null) {
      // Direction reversed — reset anchor so threshold is measured from here
      lastScrollTop.current = currentScrollTop;
      lastDirection.current = currentDirection;
      return;
    }
    lastDirection.current = currentDirection;

    // Scrolling down past threshold
    if (delta > hideThreshold) {
      setIsVisible(false);
      scrollDirectionRef.current = 'down';
      lastScrollTop.current = currentScrollTop;
    }
    // Scrolling up past threshold
    else if (delta < -showThreshold) {
      setIsVisible(true);
      scrollDirectionRef.current = 'up';
      lastScrollTop.current = currentScrollTop;
    }
    // Small movements in same direction: accumulate delta (don't update lastScrollTop)
  }, [scrollRef, hideThreshold, showThreshold]);

  // Imperative show — e.g. after sending a message
  const show = useCallback(() => {
    setIsVisible(true);
    // Reset anchor to current position so next scroll-down starts fresh
    if (scrollRef.current) {
      lastScrollTop.current = scrollRef.current.scrollTop;
    }
  }, [scrollRef]);

  useEffect(() => {
    if (disabled) {
      setIsVisible(true);
      return;
    }

    const el = scrollRef.current;
    if (!el) return;

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [scrollRef, handleScroll, disabled]);

  return { isVisible, scrollDirection: scrollDirectionRef.current, show };
}

export default useHeadroom;
