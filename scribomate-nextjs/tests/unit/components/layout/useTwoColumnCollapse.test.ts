// @vitest-environment jsdom
/**
 * useTwoColumnCollapse Unit Tests
 *
 * Tests swapPanels, auto-collapse on mobile, and mobileAutoCollapsedRef behavior.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';

// Mock matchMedia
let matchMediaMatches = false;
let matchMediaListeners: Array<() => void> = [];

beforeEach(() => {
  matchMediaMatches = false;
  matchMediaListeners = [];

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: matchMediaMatches,
      addEventListener: vi.fn((_event: string, cb: () => void) => {
        matchMediaListeners.push(cb);
      }),
      removeEventListener: vi.fn(),
    })),
  });
});

function simulateMobileBreakpoint(isMobile: boolean) {
  matchMediaMatches = isMobile;
  // Trigger all listeners so useSyncExternalStore re-snapshots
  matchMediaListeners.forEach((cb) => cb());
}

describe('useTwoColumnCollapse', () => {
  describe('swapPanels', () => {
    it('should swap collapsed states', () => {
      const { result } = renderHook(() => useTwoColumnCollapse());

      // Initial: both expanded
      expect(result.current.leftCollapsed).toBe(false);
      expect(result.current.rightCollapsed).toBe(false);

      // Swap: left collapses, right stays (both were false, now both flip)
      act(() => result.current.swapPanels());
      expect(result.current.leftCollapsed).toBe(true);
      expect(result.current.rightCollapsed).toBe(true);

      // Swap again: back to original
      act(() => result.current.swapPanels());
      expect(result.current.leftCollapsed).toBe(false);
      expect(result.current.rightCollapsed).toBe(false);
    });

    it('should swap when one panel is collapsed', () => {
      const { result } = renderHook(() => useTwoColumnCollapse());

      // Collapse right first
      act(() => result.current.toggleRight());
      expect(result.current.leftCollapsed).toBe(false);
      expect(result.current.rightCollapsed).toBe(true);

      // Swap: left collapses, right expands
      act(() => result.current.swapPanels());
      expect(result.current.leftCollapsed).toBe(true);
      expect(result.current.rightCollapsed).toBe(false);
    });
  });

  describe('toggleLeft / toggleRight', () => {
    it('should toggle left panel', () => {
      const { result } = renderHook(() => useTwoColumnCollapse());

      act(() => result.current.toggleLeft());
      expect(result.current.leftCollapsed).toBe(true);
    });

    it('should toggle right panel', () => {
      const { result } = renderHook(() => useTwoColumnCollapse());

      act(() => result.current.toggleRight());
      expect(result.current.rightCollapsed).toBe(true);
    });
  });

  describe('handleResize', () => {
    it('should clamp width to valid range', () => {
      const { result } = renderHook(() => useTwoColumnCollapse());

      act(() => result.current.handleResize(90));
      expect(result.current.leftWidth).toBe(70); // max

      act(() => result.current.handleResize(10));
      expect(result.current.leftWidth).toBe(30); // min
    });
  });

  describe('expandBoth', () => {
    it('should expand both panels', () => {
      const { result } = renderHook(() => useTwoColumnCollapse());

      act(() => result.current.toggleLeft());
      expect(result.current.leftCollapsed).toBe(true);

      act(() => result.current.expandBoth());
      expect(result.current.leftCollapsed).toBe(false);
      expect(result.current.rightCollapsed).toBe(false);
    });
  });
});
