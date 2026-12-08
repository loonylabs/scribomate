'use client';

/**
 * useReaderPosition
 *
 * Persists the current chapter index per book in localStorage so a reload
 * lands the reader where the user left off. Shared by both Reader surfaces
 * (Story Spark page + Whiteboard sidepanel-tab).
 *
 * Key: `storyReader:position:{bookId}` (neutral, not Spark-only).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export function useReaderPosition(
  bookId: string | null,
  totalSections: number,
): [number, (next: number | ((prev: number) => number)) => void] {
  const [current, setCurrent] = useState(0);

  const localKey = bookId ? `storyReader:position:${bookId}` : null;

  // Gate so the persist-effect cannot clobber localStorage on the very first
  // mount BEFORE the read-effect's setCurrent has been committed. Without
  // this, mounting on a saved position of e.g. "2" would write "0" once
  // (closure-captured initial state) before the read-effect's update lands.
  const hasRestoredRef = useRef(false);

  // Reset the gate whenever the book changes — we need to read again for the
  // new book before allowing writes for it.
  useEffect(() => {
    hasRestoredRef.current = false;
  }, [localKey]);

  // Read initial position from localStorage once we know the section count.
  useEffect(() => {
    if (!localKey || totalSections <= 0) return;
    try {
      const raw = window.localStorage.getItem(localKey);
      const idx = raw === null ? NaN : Number(raw);
      if (Number.isFinite(idx) && idx > 0 && idx < totalSections) {
        setCurrent(idx);
      }
    } catch {
      /* localStorage blocked — no-op */
    } finally {
      hasRestoredRef.current = true;
    }
  }, [localKey, totalSections]);

  // Persist on every change — but only after the read-effect has settled.
  useEffect(() => {
    if (!localKey) return;
    if (!hasRestoredRef.current) return;
    try {
      window.localStorage.setItem(localKey, String(current));
    } catch {
      /* ignore */
    }
  }, [localKey, current]);

  // Stable setter that always clamps to [0, totalSections-1].
  const setClamped = useCallback(
    (next: number | ((prev: number) => number)) => {
      setCurrent((prev) => {
        const value = typeof next === 'function' ? next(prev) : next;
        if (!Number.isFinite(value)) return prev;
        return Math.max(0, Math.min(totalSections - 1, value));
      });
    },
    [totalSections],
  );

  return [current, setClamped];
}
