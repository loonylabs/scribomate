'use client';

// src/components/layout/hooks/useFloatingMenuPosition.ts
/**
 * Hook for FloatingMenu position toggling
 * - Normal: Menu at right edge of left panel (horizontal)
 * - One panel collapsed: Menu in collapsed column (vertical)
 * - Position dynamically calculated based on actual panel widths
 * - Provides smooth transition animation
 */

import { useMemo, CSSProperties } from 'react';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { LAYOUT_CONFIG, LAYOUT_UTILS } from '@/lib/config/layout.config';

export type MenuPosition = 'left' | 'right';
export type CollapsedSide = 'left' | 'right' | null;

export interface FloatingMenuPositionConfig {
  position: MenuPosition;
  positionStyle: CSSProperties;
  isVertical: boolean;
  collapsedSide: CollapsedSide;
}

export const useFloatingMenuPosition = (
  leftCollapsed: boolean,
  rightCollapsed: boolean,
  leftWidth: number = LAYOUT_CONFIG.twoColumn.defaults.leftWidth
): FloatingMenuPositionConfig => {
  // Vertical mode: Exactly one panel is collapsed (XOR)
  const isVertical = useMemo(
    () => leftCollapsed !== rightCollapsed,
    [leftCollapsed, rightCollapsed]
  );

  // Which side is collapsed?
  const collapsedSide: CollapsedSide = useMemo(() => {
    if (leftCollapsed) return 'left';
    if (rightCollapsed) return 'right';
    return null;
  }, [leftCollapsed, rightCollapsed]);

  const position: MenuPosition = useMemo(() => {
    // Menu jumps to right when either panel is collapsed
    return (leftCollapsed || rightCollapsed) ? 'right' : 'left';
  }, [leftCollapsed, rightCollapsed]);

  const isMobile = useIsMobile();

  const positionStyle: CSSProperties = useMemo(() => {
    const baseStyle: CSSProperties = {
      position: 'absolute',
      zIndex: 100,
    };

    if (isVertical && collapsedSide) {
      const { verticalTopOffset, mobileEdgeOffset } = LAYOUT_CONFIG.twoColumn.floatingMenu;
      const maxHeight = `calc(100vh - ${verticalTopOffset * 2}px)`;

      if (collapsedSide === 'left') {
        if (isMobile) {
          return { ...baseStyle, top: verticalTopOffset, left: mobileEdgeOffset, maxHeight };
        }
        return {
          ...baseStyle,
          top: verticalTopOffset,
          left: LAYOUT_UTILS.getCollapsedCenterOffset(),
          maxHeight,
          transform: 'translateX(-50%)',
        };
      } else {
        if (isMobile) {
          return { ...baseStyle, top: verticalTopOffset, right: mobileEdgeOffset, maxHeight };
        }
        // Use right-based positioning to avoid 100vw overflow with scrollbar
        return {
          ...baseStyle,
          top: verticalTopOffset,
          right: LAYOUT_UTILS.getCollapsedCenterOffset(),
          maxHeight,
          transform: 'translateX(50%)',
        };
      }
    } else if (position === 'right') {
      // Both panels visible but menu on right (should not happen, fallback)
      return {
        ...baseStyle,
        top: LAYOUT_CONFIG.twoColumn.topOffset,
        right: 16,
      };
    } else {
      // Normal horizontal mode: both panels visible
      const rightWidth = 100 - leftWidth;
      const menuRightPosition = `${rightWidth + LAYOUT_CONFIG.twoColumn.floatingMenu.gapPercentage}%`;

      return {
        ...baseStyle,
        top: LAYOUT_CONFIG.twoColumn.topOffset,
        right: menuRightPosition,
      };
    }
  }, [isVertical, collapsedSide, position, leftWidth, isMobile]);

  return {
    position,
    positionStyle,
    isVertical,
    collapsedSide,
  };
};

export default useFloatingMenuPosition;
