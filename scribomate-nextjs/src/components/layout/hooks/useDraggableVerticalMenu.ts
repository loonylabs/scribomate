'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { LAYOUT_CONFIG } from '@/lib/config/layout.config';
import type { CollapsedSide } from './useFloatingMenuPosition';

const STORAGE_KEY_PREFIX = 'floatingMenu.verticalTop';

function getStorageKey(collapsedSide: CollapsedSide): string {
  return collapsedSide === 'right'
    ? `${STORAGE_KEY_PREFIX}.rightCollapsed`
    : `${STORAGE_KEY_PREFIX}.leftCollapsed`;
}

function loadSavedTop(collapsedSide: CollapsedSide): number {
  if (typeof window === 'undefined') return LAYOUT_CONFIG.twoColumn.floatingMenu.verticalTopOffset;
  try {
    const raw = localStorage.getItem(getStorageKey(collapsedSide));
    if (raw !== null) {
      const parsed = parseFloat(raw);
      if (!isNaN(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return LAYOUT_CONFIG.twoColumn.floatingMenu.verticalTopOffset;
}

export interface DraggableVerticalMenuResult {
  dragTop: number | undefined;
  isDragging: boolean;
}

export function useDraggableVerticalMenu(
  isVertical: boolean,
  collapsedSide: CollapsedSide,
  menuRef: React.RefObject<HTMLDivElement | null>
): DraggableVerticalMenuResult {
  const isMobile = useIsMobile();
  const active = isMobile && isVertical && collapsedSide !== null;

  const [dragTop, setDragTop] = useState<number>(() =>
    active ? loadSavedTop(collapsedSide) : LAYOUT_CONFIG.twoColumn.floatingMenu.verticalTopOffset
  );

  useEffect(() => {
    if (!active) return;
    setDragTop(loadSavedTop(collapsedSide));
  }, [collapsedSide, active]);

  const [isDragging, setIsDragging] = useState(false);
  const startTouchYRef = useRef<number>(0);
  const startTopRef = useRef<number>(0);
  const dragTopRef = useRef<number>(dragTop);

  useEffect(() => { dragTopRef.current = dragTop; }, [dragTop]);

  const clamp = useCallback((value: number): number => {
    const menuHeight = menuRef.current?.offsetHeight ?? 120;
    const min = 60;
    const max = (typeof window !== 'undefined' ? window.innerHeight : 800) - menuHeight - 16;
    return Math.min(Math.max(value, min), max);
  }, [menuRef]);

  // Register touch events imperatively so touchmove can use { passive: false }
  // and call preventDefault() to suppress page scroll during drag.
  useEffect(() => {
    const el = menuRef.current;
    if (!el || !active) return;

    const handleTouchStart = (e: TouchEvent) => {
      setIsDragging(true);
      startTouchYRef.current = e.touches[0].clientY;
      startTopRef.current = dragTopRef.current;
    };

    const handleTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const delta = e.touches[0].clientY - startTouchYRef.current;
      setDragTop(prev => {
        const next = clamp(startTopRef.current + delta);
        dragTopRef.current = next;
        return next;
      });
    };

    const handleTouchEnd = () => {
      setIsDragging(false);
      if (collapsedSide === null) return;
      try {
        localStorage.setItem(getStorageKey(collapsedSide), dragTopRef.current.toString());
      } catch {
        // ignore
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
    };
  }, [active, collapsedSide, clamp, menuRef]);

  if (!active) {
    return { dragTop: undefined, isDragging: false };
  }

  return { dragTop, isDragging };
}
