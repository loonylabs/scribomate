'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Trigger mount this far OUTSIDE the viewport. Larger values = earlier load. */
  rootMargin?: string;
  /** Time-based fallback when IntersectionObserver is unavailable (older browsers). */
  fallbackDelayMs?: number;
}

/**
 * Lazily mounts `children` only after the placeholder enters the viewport
 * (with `rootMargin` buffer). Until then, renders an empty container so the
 * downstream JS chunk for `children` is never fetched.
 *
 * - `IntersectionObserver` available → mount on first intersection, then disconnect
 * - `IntersectionObserver` missing → mount after `fallbackDelayMs` so users on
 *   older browsers still see the content (avoids "ewig leer" failure mode)
 */
export function MountOnIntersect({
  children,
  rootMargin = '300px',
  fallbackDelayMs = 1500,
}: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible) return;

    if (typeof IntersectionObserver === 'undefined') {
      const t = window.setTimeout(() => setVisible(true), fallbackDelayMs);
      return () => window.clearTimeout(t);
    }

    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [rootMargin, fallbackDelayMs, visible]);

  return <div ref={ref}>{visible ? children : null}</div>;
}
