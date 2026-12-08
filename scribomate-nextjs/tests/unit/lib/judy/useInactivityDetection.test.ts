// @vitest-environment jsdom
/**
 * useInactivityDetection Hook Unit Tests
 *
 * Tests the inactivity detection logic including configurable reset events.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useInactivityDetection, ActivityEvent } from '@/lib/hooks/judy/useInactivityDetection';

describe('useInactivityDetection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('basic functionality', () => {
    it('should call onInactive after threshold seconds', async () => {
      const onInactive = vi.fn();

      renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
        })
      );

      // Should not trigger immediately
      expect(onInactive).not.toHaveBeenCalled();

      // Advance timer by 30 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });

      expect(onInactive).toHaveBeenCalledTimes(1);
    });

    it('should not call onInactive when disabled', async () => {
      const onInactive = vi.fn();

      renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
          enabled: false,
        })
      );

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });

      expect(onInactive).not.toHaveBeenCalled();
    });

    it('should only trigger once per threshold period', async () => {
      const onInactive = vi.fn();

      renderHook(() =>
        useInactivityDetection({
          threshold: 10,
          onInactive,
        })
      );

      // Trigger first time
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10000);
      });

      expect(onInactive).toHaveBeenCalledTimes(1);

      // Wait longer - should not trigger again
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000);
      });

      expect(onInactive).toHaveBeenCalledTimes(1);
    });
  });

  describe('reset events', () => {
    it('should default to keydown only', async () => {
      const onInactive = vi.fn();

      renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
        })
      );

      // Advance 15 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      // Simulate keydown - should reset timer
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      });

      // Advance another 20 seconds (total 35 from start, but only 20 from keydown)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000);
      });

      // Should not have triggered yet (only 20s since last keydown)
      expect(onInactive).not.toHaveBeenCalled();

      // Advance 15 more seconds (total 35 since keydown)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      expect(onInactive).toHaveBeenCalledTimes(1);
    });

    it('should NOT reset on mousemove by default', async () => {
      const onInactive = vi.fn();

      renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
        })
      );

      // Advance 15 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      // Simulate mousemove - should NOT reset timer (not in default events)
      act(() => {
        document.dispatchEvent(new MouseEvent('mousemove'));
      });

      // Advance 20 more seconds (total 35 seconds)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000);
      });

      // Should have triggered because mousemove doesn't reset
      expect(onInactive).toHaveBeenCalledTimes(1);
    });

    it('should support custom reset events', async () => {
      const onInactive = vi.fn();
      const customEvents: ActivityEvent[] = ['click', 'scroll'];

      renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
          resetEvents: customEvents,
        })
      );

      // Advance 15 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      // Simulate click - should reset timer
      act(() => {
        document.dispatchEvent(new MouseEvent('click'));
      });

      // Advance 20 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000);
      });

      // Should not have triggered yet
      expect(onInactive).not.toHaveBeenCalled();

      // Advance 15 more seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      expect(onInactive).toHaveBeenCalledTimes(1);
    });

    it('should ignore non-configured events with custom reset events', async () => {
      const onInactive = vi.fn();
      const customEvents: ActivityEvent[] = ['click']; // Only click

      renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
          resetEvents: customEvents,
        })
      );

      // Advance 15 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      // Simulate keydown - should NOT reset timer (not in custom events)
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      });

      // Advance 20 more seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000);
      });

      // Should have triggered because keydown was not in custom events
      expect(onInactive).toHaveBeenCalledTimes(1);
    });
  });

  describe('getInactivitySeconds', () => {
    it('should return current inactivity duration', async () => {
      const onInactive = vi.fn();

      const { result } = renderHook(() =>
        useInactivityDetection({
          threshold: 60,
          onInactive,
        })
      );

      // Initially should be close to 0
      expect(result.current.getInactivitySeconds()).toBeLessThanOrEqual(1);

      // Advance 10 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10000);
      });

      // Should report ~10 seconds
      const seconds = result.current.getInactivitySeconds();
      expect(seconds).toBeGreaterThanOrEqual(9);
      expect(seconds).toBeLessThanOrEqual(11);
    });
  });

  describe('resetTimer', () => {
    it('should allow manual timer reset', async () => {
      const onInactive = vi.fn();

      const { result } = renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
        })
      );

      // Advance 25 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(25000);
      });

      // Manually reset
      act(() => {
        result.current.resetTimer();
      });

      // Advance 10 more seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10000);
      });

      // Should not have triggered (only 10s since reset)
      expect(onInactive).not.toHaveBeenCalled();

      // Advance 25 more seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(25000);
      });

      expect(onInactive).toHaveBeenCalledTimes(1);
    });
  });

  describe('cleanup', () => {
    it('should clear timer on unmount', async () => {
      const onInactive = vi.fn();

      const { unmount } = renderHook(() =>
        useInactivityDetection({
          threshold: 30,
          onInactive,
        })
      );

      // Advance 15 seconds
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      // Unmount
      unmount();

      // Advance more time
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });

      // Should not have triggered after unmount
      expect(onInactive).not.toHaveBeenCalled();
    });
  });
});
