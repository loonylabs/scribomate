'use client';

/**
 * useInactivityDetection Hook
 *
 * Detects user inactivity and triggers a callback after a specified threshold.
 * Used by Judy to detect when users might be stuck and need help.
 *
 * Features:
 * - Configurable threshold in seconds
 * - Configurable reset events (default: only keydown for "stuck" detection)
 * - Can be enabled/disabled dynamically
 * - Returns current inactivity duration
 */

import { useEffect, useRef, useCallback } from 'react';

/**
 * Default activity events that reset the inactivity timer.
 * Only keyboard input by default - mouse movement doesn't indicate user is "working"
 */
const DEFAULT_RESET_EVENTS = ['keydown'] as const;

/**
 * All possible activity events that can be used
 */
export type ActivityEvent =
  | 'mousedown'
  | 'mousemove'
  | 'keydown'
  | 'touchstart'
  | 'scroll'
  | 'click';

interface UseInactivityDetectionOptions {
  /** Seconds of inactivity before triggering callback */
  threshold: number;
  /** Callback when inactivity threshold is reached */
  onInactive: () => void;
  /** Enable/disable detection (default: true) */
  enabled?: boolean;
  /**
   * Events that reset the inactivity timer (default: ['keydown'])
   * For "stuck" detection, only keyboard input matters - mouse movement
   * doesn't mean the user knows what to type.
   */
  resetEvents?: readonly ActivityEvent[];
}

interface UseInactivityDetectionReturn {
  /** Get current inactivity duration in seconds */
  getInactivitySeconds: () => number;
  /** Manually reset the inactivity timer */
  resetTimer: () => void;
}

export function useInactivityDetection({
  threshold,
  onInactive,
  enabled = true,
  resetEvents = DEFAULT_RESET_EVENTS,
}: UseInactivityDetectionOptions): UseInactivityDetectionReturn {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const hasTriggeredRef = useRef<boolean>(false);

  /**
   * Reset the inactivity timer
   */
  const resetTimer = useCallback(() => {
    lastActivityRef.current = Date.now();
    hasTriggeredRef.current = false;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    if (enabled) {
      timerRef.current = setTimeout(() => {
        if (!hasTriggeredRef.current) {
          hasTriggeredRef.current = true;
          onInactive();
        }
      }, threshold * 1000);
    }
  }, [threshold, onInactive, enabled]);

  /**
   * Get current inactivity duration in seconds
   */
  const getInactivitySeconds = useCallback(() => {
    return Math.floor((Date.now() - lastActivityRef.current) / 1000);
  }, []);

  useEffect(() => {
    if (!enabled) {
      // Clear timer when disabled
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    // Handle activity events
    const handleActivity = () => {
      resetTimer();
    };

    // Register event listeners for configured reset events
    resetEvents.forEach((event) => {
      document.addEventListener(event, handleActivity, { passive: true });
    });

    // Start initial timer
    resetTimer();

    // Cleanup
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      resetEvents.forEach((event) => {
        document.removeEventListener(event, handleActivity);
      });
    };
  }, [enabled, resetTimer, resetEvents]);

  return {
    getInactivitySeconds,
    resetTimer,
  };
}
