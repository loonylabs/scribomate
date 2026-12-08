'use client';

import { useEffect, useRef, useCallback } from 'react';

const SWIPE_THRESHOLD_PX = 60;
const SWIPE_VELOCITY_THRESHOLD = 0.3; // px/ms
const SWIPE_VELOCITY_MIN_PX = 20;
const DIRECTION_LOCK_PX = 10;

interface UseSwipePanelsOptions {
  isVerticalMode: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onSwap?: () => void;
}

export interface SwipePanelsResult {
  containerRef: (el: HTMLDivElement | null) => void;
  swipeHandlers: {
    onTouchStart: (e: React.TouchEvent) => void;
    onTouchEnd: (e: React.TouchEvent) => void;
  };
}

export function useSwipePanels({
  isVerticalMode,
  leftCollapsed,
  rightCollapsed,
  onSwap,
}: UseSwipePanelsOptions): SwipePanelsResult {
  const containerElRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const directionLockRef = useRef<'horizontal' | 'vertical' | null>(null);

  // Non-passive touchmove listener to allow preventDefault (blocks scroll during horizontal swipe)
  useEffect(() => {
    const el = containerElRef.current;
    if (!el) return;

    const handleTouchMove = (e: TouchEvent) => {
      if (!isVerticalMode) return;

      const deltaX = e.touches[0].clientX - startXRef.current;
      const deltaY = e.touches[0].clientY - startYRef.current;

      if (directionLockRef.current === null) {
        if (Math.abs(deltaX) > DIRECTION_LOCK_PX && Math.abs(deltaX) > Math.abs(deltaY)) {
          directionLockRef.current = 'horizontal';
        } else if (Math.abs(deltaY) > DIRECTION_LOCK_PX) {
          directionLockRef.current = 'vertical';
        }
      }

      if (directionLockRef.current === 'horizontal') {
        e.preventDefault();
      }
    };

    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', handleTouchMove);
  }, [isVerticalMode]);

  const containerRef = useCallback((el: HTMLDivElement | null) => {
    containerElRef.current = el;
  }, []);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
    startTimeRef.current = Date.now();
    directionLockRef.current = null;
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!isVerticalMode || directionLockRef.current !== 'horizontal' || !onSwap) return;

    const deltaX = e.changedTouches[0].clientX - startXRef.current;
    const elapsed = Date.now() - startTimeRef.current;
    const velocity = Math.abs(deltaX) / elapsed;
    const isFastSwipe = velocity > SWIPE_VELOCITY_THRESHOLD && Math.abs(deltaX) > SWIPE_VELOCITY_MIN_PX;
    const isLongSwipe = Math.abs(deltaX) > SWIPE_THRESHOLD_PX;

    if (isFastSwipe || isLongSwipe) {
      // Swipe left → show right panel (only if left is currently active)
      if (deltaX < 0 && !leftCollapsed) {
        onSwap();
      }
      // Swipe right → show left panel (only if right is currently active)
      if (deltaX > 0 && !rightCollapsed) {
        onSwap();
      }
    }

    directionLockRef.current = null;
  }, [isVerticalMode, leftCollapsed, rightCollapsed, onSwap]);

  return {
    containerRef,
    swipeHandlers: { onTouchStart, onTouchEnd },
  };
}
