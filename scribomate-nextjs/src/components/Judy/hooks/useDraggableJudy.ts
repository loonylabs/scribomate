'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { LAYOUT_CONFIG } from '@/lib/config/layout.config';

const STORAGE_KEY = 'judy.position.top';
const CLICK_THRESHOLD_PX = 5;
const ICON_HEIGHT_FALLBACK = LAYOUT_CONFIG.floatingAvatar.iconSize;
// Hook only runs on mobile, so default-position math uses mobile values.
const MOBILE_BOTTOM_PX = LAYOUT_CONFIG.floatingAvatar.mobile.bottom;

function loadSavedTop(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed = parseFloat(raw);
    if (!isNaN(parsed)) return parsed;
  } catch {
    // ignore
  }
  return null;
}

export interface DraggableJudyResult {
  /** Current top in px when dragged, undefined when default position should apply */
  dragTop: number | undefined;
  /** True while the user is actively dragging */
  isDragging: boolean;
  /** True when the latest touch was a drag — caller should use to suppress click */
  wasDraggedRef: React.RefObject<boolean>;
  /** Callback ref to attach to the icon container. Triggers listener (re)attach on mount. */
  ref: (node: HTMLDivElement | null) => void;
}

/**
 * Mobile-only vertical drag for the Judy avatar. Persists position to localStorage.
 *
 * Click-vs-drag: a touch with movement < 5px is treated as a tap (click fires
 * normally). Once the threshold is crossed, preventDefault() suppresses the
 * synthetic click and the consumer reads `wasDraggedRef.current` to bail.
 *
 * Uses a state-backed callback ref instead of a RefObject so the listener
 * effect re-runs when the icon mounts later (Judy is conditionally rendered
 * after `tipsEnabled` resolves async). A plain RefObject would not trigger
 * a dependency change when `.current` is assigned.
 */
export function useDraggableJudy(): DraggableJudyResult {
  const isMobile = useIsMobile();

  // State-backed element ref — setting this triggers a re-render so the
  // listener effect picks up the mounted node.
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const refCallback = useCallback((node: HTMLDivElement | null) => {
    setElement(node);
  }, []);

  const [dragTop, setDragTop] = useState<number | undefined>(() =>
    isMobile ? loadSavedTop() ?? undefined : undefined
  );

  useEffect(() => {
    if (isMobile) {
      const saved = loadSavedTop();
      setDragTop(saved ?? undefined);
    } else {
      setDragTop(undefined);
    }
  }, [isMobile]);

  const [isDragging, setIsDragging] = useState(false);
  const startTouchYRef = useRef(0);
  const startTopRef = useRef(0);
  const dragTopRef = useRef(dragTop);
  const wasDraggedRef = useRef(false);

  useEffect(() => {
    dragTopRef.current = dragTop;
  }, [dragTop]);

  const clamp = useCallback((value: number): number => {
    const elementHeight = element?.offsetHeight ?? ICON_HEIGHT_FALLBACK;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
    const min = 16;
    const max = viewportHeight - elementHeight - 16;
    return Math.min(Math.max(value, min), max);
  }, [element]);

  // Resolves the current visual top of the icon — uses dragTop when set,
  // otherwise reads the actual rect (handles default position).
  const getCurrentTop = useCallback((): number => {
    if (dragTopRef.current !== undefined) return dragTopRef.current;
    if (element) {
      const rect = element.getBoundingClientRect();
      return rect.top;
    }
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
    return viewportHeight - ICON_HEIGHT_FALLBACK - MOBILE_BOTTOM_PX;
  }, [element]);

  useEffect(() => {
    if (!element || !isMobile) return;

    const handleTouchStart = (e: TouchEvent) => {
      startTouchYRef.current = e.touches[0].clientY;
      startTopRef.current = getCurrentTop();
      wasDraggedRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      const delta = e.touches[0].clientY - startTouchYRef.current;
      if (Math.abs(delta) < CLICK_THRESHOLD_PX && !wasDraggedRef.current) {
        return;
      }
      e.preventDefault();
      if (!wasDraggedRef.current) {
        wasDraggedRef.current = true;
        setIsDragging(true);
      }
      const next = clamp(startTopRef.current + delta);
      dragTopRef.current = next;
      setDragTop(next);
    };

    const handleTouchEnd = () => {
      setIsDragging(false);
      if (!wasDraggedRef.current) return;
      try {
        localStorage.setItem(STORAGE_KEY, String(dragTopRef.current));
      } catch {
        // ignore
      }
    };

    element.addEventListener('touchstart', handleTouchStart, { passive: true });
    element.addEventListener('touchmove', handleTouchMove, { passive: false });
    element.addEventListener('touchend', handleTouchEnd, { passive: true });
    element.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      element.removeEventListener('touchstart', handleTouchStart);
      element.removeEventListener('touchmove', handleTouchMove);
      element.removeEventListener('touchend', handleTouchEnd);
      element.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [element, isMobile, clamp, getCurrentTop]);

  // Re-clamp on viewport resize (e.g., orientation change) so a saved position
  // doesn't leave Judy off-screen.
  useEffect(() => {
    if (!isMobile) return;

    const handleResize = () => {
      if (dragTopRef.current === undefined) return;
      const next = clamp(dragTopRef.current);
      if (next !== dragTopRef.current) {
        dragTopRef.current = next;
        setDragTop(next);
        try {
          localStorage.setItem(STORAGE_KEY, String(next));
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isMobile, clamp]);

  return { dragTop, isDragging, wasDraggedRef, ref: refCallback };
}
