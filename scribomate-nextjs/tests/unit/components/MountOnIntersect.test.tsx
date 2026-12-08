// @vitest-environment jsdom
/**
 * Bug-Hunting tests for MountOnIntersect.
 *
 * Provokes the failure modes documented in
 * docs/performance/test-strategy.md SSR-4 and SSR-5:
 * - IntersectionObserver missing → must NOT remain "ewig leer"
 * - Element never enters viewport → fallback timer eventually mounts
 * - Component unmount during observe → no Memory-Leak (disconnect called)
 * - Children NOT rendered before first intersection
 */

import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { render, act, screen } from '@testing-library/react';
import { MountOnIntersect } from '@/components/shared/MountOnIntersect';

interface ObserverInstance {
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  unobserve: ReturnType<typeof vi.fn>;
  callback: IntersectionObserverCallback;
  options: IntersectionObserverInit | undefined;
}

const observers: ObserverInstance[] = [];

function setupObserver() {
  observers.length = 0;
  const MockIO = vi.fn(function (
    this: ObserverInstance,
    cb: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.callback = cb;
    this.options = options;
    this.observe = vi.fn();
    this.disconnect = vi.fn();
    this.unobserve = vi.fn();
    observers.push(this);
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).IntersectionObserver = MockIO as any;
}

beforeEach(() => {
  vi.useFakeTimers();
  setupObserver();
});

afterEach(() => {
  vi.useRealTimers();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (window as any).IntersectionObserver;
});

describe('MountOnIntersect — happy path', () => {
  test('does NOT render children before first intersection', () => {
    render(
      <MountOnIntersect>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );
    expect(screen.queryByTestId('lazy-child')).toBeNull();
  });

  test('renders children after intersection event', () => {
    render(
      <MountOnIntersect>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );

    expect(observers).toHaveLength(1);
    act(() => {
      observers[0].callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        observers[0] as unknown as IntersectionObserver,
      );
    });

    expect(screen.getByTestId('lazy-child')).toBeInTheDocument();
  });

  test('disconnects observer after first intersection (no further events processed)', () => {
    render(
      <MountOnIntersect>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );

    act(() => {
      observers[0].callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        observers[0] as unknown as IntersectionObserver,
      );
    });
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  test('honors rootMargin prop passed to IntersectionObserver', () => {
    render(
      <MountOnIntersect rootMargin="500px">
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );
    expect(observers[0].options?.rootMargin).toBe('500px');
  });

  test('non-intersecting events leave children hidden', () => {
    render(
      <MountOnIntersect>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );

    act(() => {
      observers[0].callback(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        observers[0] as unknown as IntersectionObserver,
      );
    });

    expect(screen.queryByTestId('lazy-child')).toBeNull();
    expect(observers[0].disconnect).not.toHaveBeenCalled();
  });
});

describe('MountOnIntersect — bug-hunt: IntersectionObserver unavailable', () => {
  test('mounts children via fallback timer when IO is missing', () => {
    // Remove IntersectionObserver BEFORE rendering
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).IntersectionObserver;

    render(
      <MountOnIntersect fallbackDelayMs={1500}>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );

    // Initially still hidden — timer hasn't fired
    expect(screen.queryByTestId('lazy-child')).toBeNull();

    // Advance just before the fallback delay — still hidden
    act(() => {
      vi.advanceTimersByTime(1499);
    });
    expect(screen.queryByTestId('lazy-child')).toBeNull();

    // Cross the threshold — now visible
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId('lazy-child')).toBeInTheDocument();
  });

  test('default fallbackDelayMs (1500ms) used when prop omitted', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).IntersectionObserver;

    render(
      <MountOnIntersect>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByTestId('lazy-child')).toBeInTheDocument();
  });

  test('does NOT remain "ewig leer" — content always becomes visible', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).IntersectionObserver;

    render(
      <MountOnIntersect>
        <div data-testid="lazy-child">important</div>
      </MountOnIntersect>,
    );

    // Skip ahead 5 seconds — well past any sane fallback delay
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId('lazy-child')).toBeInTheDocument();
  });
});

describe('MountOnIntersect — bug-hunt: lifecycle / leaks', () => {
  test('unmount before intersection clears the observer', () => {
    const { unmount } = render(
      <MountOnIntersect>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );
    expect(observers).toHaveLength(1);
    unmount();
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  test('unmount after intersection clears the (already-disconnected) observer cleanly', () => {
    const { unmount } = render(
      <MountOnIntersect>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );

    act(() => {
      observers[0].callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        observers[0] as unknown as IntersectionObserver,
      );
    });

    expect(() => unmount()).not.toThrow();
  });

  test('unmount when IO is unavailable clears the fallback timer', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).IntersectionObserver;

    const { unmount } = render(
      <MountOnIntersect fallbackDelayMs={1000}>
        <div data-testid="lazy-child">payload</div>
      </MountOnIntersect>,
    );

    // Unmount before fallback fires
    unmount();

    // Advance past fallback — should NOT throw "Can't perform a React state
    // update on an unmounted component" or render anything
    expect(() =>
      act(() => {
        vi.advanceTimersByTime(2000);
      }),
    ).not.toThrow();
  });
});
