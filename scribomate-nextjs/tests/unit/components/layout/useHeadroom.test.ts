// @vitest-environment jsdom
/**
 * useHeadroom Unit Tests
 *
 * Tests the headroom scroll behavior: hide on scroll-down, show on scroll-up.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useHeadroom } from '@/components/layout/hooks/useHeadroom';

// Helper: create a mock scroll container with controllable scrollTop
function createMockScrollContainer(initialScrollTop = 0) {
  let scrollHandler: ((e: Event) => void) | null = null;

  const el = {
    scrollTop: initialScrollTop,
    addEventListener: vi.fn((event: string, handler: EventListenerOrEventListenerObject) => {
      if (event === 'scroll') scrollHandler = handler as (e: Event) => void;
    }),
    removeEventListener: vi.fn(),
  } as unknown as HTMLDivElement;

  const simulateScroll = (newScrollTop: number) => {
    el.scrollTop = newScrollTop;
    scrollHandler?.(new Event('scroll'));
  };

  return { el, ref: { current: el }, simulateScroll };
}

describe('useHeadroom', () => {
  it('should start visible', () => {
    const { ref } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref }));

    expect(result.current.isVisible).toBe(true);
  });

  it('should hide after scrolling down past threshold', () => {
    const { ref, simulateScroll } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref, hideThreshold: 10 }));

    act(() => simulateScroll(20));

    expect(result.current.isVisible).toBe(false);
  });

  it('should not hide on small scroll below threshold', () => {
    const { ref, simulateScroll } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref, hideThreshold: 10 }));

    act(() => simulateScroll(5));

    expect(result.current.isVisible).toBe(true);
  });

  it('should show again on scroll-up past showThreshold', () => {
    const { ref, simulateScroll } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref, hideThreshold: 10, showThreshold: 5 }));

    // Scroll down to hide
    act(() => simulateScroll(50));
    expect(result.current.isVisible).toBe(false);

    // First scroll-up: resets anchor (direction change)
    act(() => simulateScroll(45));
    // Second scroll-up: now delta from anchor exceeds showThreshold
    act(() => simulateScroll(38));
    expect(result.current.isVisible).toBe(true);
  });

  it('should always show at top (scrollTop <= 0)', () => {
    const { ref, simulateScroll } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref, hideThreshold: 10 }));

    // Hide first
    act(() => simulateScroll(50));
    expect(result.current.isVisible).toBe(false);

    // Scroll to top
    act(() => simulateScroll(0));
    expect(result.current.isVisible).toBe(true);
  });

  it('should reset anchor on direction change (no delta accumulation across reversals)', () => {
    const { ref, simulateScroll } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref, hideThreshold: 10, showThreshold: 5 }));

    // Scroll down a bit (below threshold)
    act(() => simulateScroll(6));
    expect(result.current.isVisible).toBe(true);

    // Reverse direction — scroll up a tiny bit
    act(() => simulateScroll(4));
    expect(result.current.isVisible).toBe(true);

    // Continue scrolling down from new anchor (should need full threshold from here)
    act(() => simulateScroll(8));
    // Delta from anchor (4) = 4, below threshold 10
    expect(result.current.isVisible).toBe(true);
  });

  it('should imperatively show via show()', () => {
    const { ref, simulateScroll } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref, hideThreshold: 10 }));

    // Hide
    act(() => simulateScroll(50));
    expect(result.current.isVisible).toBe(false);

    // Force show
    act(() => result.current.show());
    expect(result.current.isVisible).toBe(true);
  });

  it('should always be visible when disabled', () => {
    const { ref, simulateScroll } = createMockScrollContainer();
    const { result } = renderHook(() => useHeadroom({ scrollRef: ref, disabled: true }));

    act(() => simulateScroll(100));
    expect(result.current.isVisible).toBe(true);
  });

  it('should cleanup scroll listener on unmount', () => {
    const { ref, el } = createMockScrollContainer();
    const { unmount } = renderHook(() => useHeadroom({ scrollRef: ref }));

    unmount();

    expect(el.removeEventListener).toHaveBeenCalledWith('scroll', expect.any(Function));
  });
});
