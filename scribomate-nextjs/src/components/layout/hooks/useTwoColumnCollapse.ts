'use client';

// src/components/layout/hooks/useTwoColumnCollapse.ts
/**
 * Shared hook for coordinated two-column collapse state
 * - Prevents both panels from being collapsed simultaneously
 * - When one panel collapses, the other expands automatically
 * - Manages column widths with optional persistence
 * - Used by BookCreator, SectionCreator
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { LAYOUT_CONFIG } from '@/lib/config/layout.config';
import { logger } from '@/lib/logging';
import { useIsMobile } from '@/lib/hooks/useIsMobile';

export interface TwoColumnCollapseConfig {
  defaultLeftWidth?: number;
  minLeftWidth?: number;
  maxLeftWidth?: number;
  persistKey?: string;  // LocalStorage key for width persistence
  enableAutoDisplayMode?: boolean;  // Enable auto display mode feature
}

export interface TwoColumnCollapseState {
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  leftWidth: number;
  rightWidth: number;
  toggleLeft: () => void;
  toggleRight: () => void;
  swapPanels: () => void;
  expandBoth: () => void;
  setLeftWidth: (width: number) => void;
  handleResize: (newWidth: number) => void;
  // Auto display mode
  autoDisplayModeActive: boolean;
  autoDisplayTrigger: () => void;
  autoDisplayTriggerRight: () => void;  // Collapses LEFT, expands RIGHT (for Export tab)
  restoreFromAutoDisplay: () => void;
  deactivateAutoMode: () => void;
}

export const useTwoColumnCollapse = (config?: TwoColumnCollapseConfig): TwoColumnCollapseState => {
  const isMobile = useIsMobile();

  // Load width from localStorage if persistKey provided
  const [leftWidth, setLeftWidth] = useState(() => {
    if (config?.persistKey && typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(config.persistKey);
        if (saved) {
          const parsed = Number(saved);
          if (!isNaN(parsed) && parsed >= 30 && parsed <= 70) {
            return parsed;
          }
        }
      } catch (error) {
        logger.warn('Failed to load width from localStorage', { context: 'useTwoColumnCollapse', error: String(error) });
      }
    }
    return config?.defaultLeftWidth ?? LAYOUT_CONFIG.twoColumn.defaults.leftWidth;
  });

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  // Auto display mode state
  const enableAutoDisplay = config?.enableAutoDisplayMode !== false && LAYOUT_CONFIG.autoDisplayMode.enabled;
  const [autoDisplayModeActive, setAutoDisplayModeActive] = useState(false);
  const restoreTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Track whether the current collapse state was set by auto-collapse (not user interaction)
  const mobileAutoCollapsedRef = useRef(false);

  // Auto-collapse right panel on mobile, restore on desktop
  useEffect(() => {
    if (isMobile) {
      // Only auto-collapse if both panels are currently expanded (initial state)
      if (!leftCollapsed && !rightCollapsed) {
        setRightCollapsed(true);
        mobileAutoCollapsedRef.current = true;
      }
    } else if (mobileAutoCollapsedRef.current) {
      // Only restore if we were the ones who collapsed it
      setRightCollapsed(false);
      mobileAutoCollapsedRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to breakpoint changes
  }, [isMobile]);

  // LocalStorage persistence (debounced 500ms)
  useEffect(() => {
    if (config?.persistKey && typeof window !== 'undefined') {
      const timer = setTimeout(() => {
        try {
          localStorage.setItem(config.persistKey!, leftWidth.toString());
        } catch (error) {
          logger.warn('Failed to save width to localStorage', { context: 'useTwoColumnCollapse', error: String(error) });
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [leftWidth, config?.persistKey]);

  // Coordinated toggle for left panel. Invariant: never leave both panels collapsed.
  const toggleLeft = useCallback(() => {
    mobileAutoCollapsedRef.current = false; // User took manual control
    const newLeft = !leftCollapsed;
    setLeftCollapsed(newLeft);
    // Collapsing left while right is already collapsed → expand right so user sees *something*.
    // Expanding left while right is collapsed: leave right collapsed (user explicitly chose one-panel view).
    if (newLeft && rightCollapsed) {
      setRightCollapsed(false);
    }
  }, [leftCollapsed, rightCollapsed]);

  // Coordinated toggle for right panel. Invariant: never leave both panels collapsed.
  const toggleRight = useCallback(() => {
    mobileAutoCollapsedRef.current = false; // User took manual control
    const newRight = !rightCollapsed;
    setRightCollapsed(newRight);
    // Collapsing right while left is already collapsed → expand left so user sees *something*.
    if (newRight && leftCollapsed) {
      setLeftCollapsed(false);
    }
  }, [rightCollapsed, leftCollapsed]);

  // Swap panels: collapse the expanded one, expand the collapsed one
  const swapPanels = useCallback(() => {
    mobileAutoCollapsedRef.current = false;
    setLeftCollapsed(prev => !prev);
    setRightCollapsed(prev => !prev);
  }, []);

  // Utility to expand both panels (restore normal view)
  const expandBoth = useCallback(() => {
    setLeftCollapsed(false);
    setRightCollapsed(false);
  }, []);

  // Handle resize with validation
  const handleResize = useCallback((newWidth: number) => {
    const minWidth = config?.minLeftWidth ?? LAYOUT_CONFIG.twoColumn.defaults.minLeftWidth;
    const maxWidth = config?.maxLeftWidth ?? LAYOUT_CONFIG.twoColumn.defaults.maxLeftWidth;

    // Clamp width to valid range
    const clampedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
    setLeftWidth(clampedWidth);

    // Deactivate auto display mode when user drags resize
    if (autoDisplayModeActive) {
      setAutoDisplayModeActive(false);
    }
  }, [config?.minLeftWidth, config?.maxLeftWidth, autoDisplayModeActive]);

  // Auto display mode: Trigger on generation complete (expands LEFT, collapses RIGHT)
  const autoDisplayTrigger = useCallback(() => {
    if (!enableAutoDisplay) return;

    setAutoDisplayModeActive(true);
    setRightCollapsed(true);
    setLeftCollapsed(false);
  }, [enableAutoDisplay]);

  // Auto display mode: Trigger for Export tab (collapses LEFT, expands RIGHT)
  const autoDisplayTriggerRight = useCallback(() => {
    if (!enableAutoDisplay) return;

    setAutoDisplayModeActive(true);
    setLeftCollapsed(true);
    setRightCollapsed(false);
  }, [enableAutoDisplay]);

  // Auto display mode: Restore normal view (with debounce).
  // Skipped on mobile — the auto-display "expand both" behaviour is a desktop-only convenience.
  // On mobile, the mobile back-nav collapses the right panel intentionally; we must not re-expand it.
  const restoreFromAutoDisplay = useCallback(() => {
    if (!enableAutoDisplay || !autoDisplayModeActive) return;
    if (isMobile) {
      // Still deactivate the flag so future desktop resizes behave correctly,
      // but skip the setRightCollapsed(false) that would defeat the mobile back-nav.
      setAutoDisplayModeActive(false);
      return;
    }

    // Clear any pending restore
    if (restoreTimeoutRef.current) {
      clearTimeout(restoreTimeoutRef.current);
    }

    // Debounce the restore to prevent rapid toggling
    restoreTimeoutRef.current = setTimeout(() => {
      setAutoDisplayModeActive(false);
      setRightCollapsed(false);
    }, LAYOUT_CONFIG.autoDisplayMode.restoreDebounceDelay);
  }, [enableAutoDisplay, autoDisplayModeActive, isMobile]);

  // Auto display mode: Deactivate feature (user manually collapsed)
  const deactivateAutoMode = useCallback(() => {
    if (restoreTimeoutRef.current) {
      clearTimeout(restoreTimeoutRef.current);
    }
    setAutoDisplayModeActive(false);
  }, []);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (restoreTimeoutRef.current) {
        clearTimeout(restoreTimeoutRef.current);
      }
    };
  }, []);

  return {
    leftCollapsed,
    rightCollapsed,
    leftWidth,
    rightWidth: 100 - leftWidth,
    toggleLeft,
    toggleRight,
    swapPanels,
    expandBoth,
    setLeftWidth,
    handleResize,
    autoDisplayModeActive,
    autoDisplayTrigger,
    autoDisplayTriggerRight,
    restoreFromAutoDisplay,
    deactivateAutoMode,
  };
};

export default useTwoColumnCollapse;
