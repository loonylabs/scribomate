// @vitest-environment jsdom
/**
 * useSleepTimer — Unit Tests
 *
 * Tiny countdown utility. We test: start triggers active state, tick
 * decrements, expiry fires onExpire and clears state, cancel stops a
 * running timer, unmount cleans up.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useSleepTimer } from '@/lib/hooks/listen/useSleepTimer';

describe('useSleepTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts inactive', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer({ onExpire }));
    expect(result.current.isActive).toBe(false);
    expect(result.current.remainingMs).toBeNull();
  });

  it('start(1) sets remainingMs and isActive', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer({ onExpire }));

    act(() => result.current.start(1));
    expect(result.current.isActive).toBe(true);
    expect(result.current.remainingMs).toBe(60_000);
  });

  it('ticks down once per second', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer({ onExpire }));

    act(() => result.current.start(1));
    expect(result.current.remainingMs).toBe(60_000);

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    // Allow a small tolerance — Date.now() advances with fake timers.
    expect(result.current.remainingMs).toBeLessThanOrEqual(59_000);
    expect(result.current.remainingMs).toBeGreaterThan(58_000);
  });

  it('fires onExpire and clears state at zero', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer({ onExpire }));

    act(() => result.current.start(1));
    act(() => {
      vi.advanceTimersByTime(60_500);
    });

    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(result.current.isActive).toBe(false);
    expect(result.current.remainingMs).toBeNull();
  });

  it('cancel() stops a running timer without firing onExpire', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer({ onExpire }));

    act(() => result.current.start(5));
    act(() => result.current.cancel());

    expect(result.current.isActive).toBe(false);
    expect(result.current.remainingMs).toBeNull();

    // Even after waiting past expiry, onExpire shouldn't fire.
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('replacing a timer mid-run resets the countdown', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer({ onExpire }));

    act(() => result.current.start(1));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    act(() => result.current.start(2));
    expect(result.current.remainingMs).toBe(120_000);

    // Old timer would have fired ~30s later — but we should still be active.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(onExpire).not.toHaveBeenCalled();
    expect(result.current.isActive).toBe(true);
  });

  it('unmount cancels the timer', () => {
    const onExpire = vi.fn();
    const { result, unmount } = renderHook(() => useSleepTimer({ onExpire }));

    act(() => result.current.start(1));
    unmount();
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(onExpire).not.toHaveBeenCalled();
  });
});
