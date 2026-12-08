'use client';

// src/components/layout/TwoColumnLayout.tsx
/**
 * Web version of TwoColumnLayout with dark mode support
 * - Uses Tailwind classes for dynamic theming
 * - Includes animated background and grid pattern like HomeScreen
 * - Floating menu integration
 * - Drag-to-resize support with throttling
 */

import React, { useState, useRef, useCallback, useEffect, type MutableRefObject } from 'react';
import FloatingMenu, { FloatingMenuProps } from './FloatingMenu/FloatingMenu';
import ResizeHandle from './ResizeHandle';
import { useTwoColumnCollapse } from './hooks/useTwoColumnCollapse';
import { useSwipePanels } from './hooks/useSwipePanels';
import { throttle } from '@/lib/utils/performanceHelpers';

export interface TwoColumnLayoutProps {
  // Optional header slot
  header?: React.ReactNode;

  // FloatingMenu config
  floatingMenu: Omit<FloatingMenuProps, 'leftPanelCollapsed' | 'rightPanelCollapsed' | 'whiteboardOrigin' | 'onSwapPanels'>;
  
  // Whiteboard integration
  whiteboardOrigin?: boolean;

  // Content - Content-Areas handle their own collapse/scroll logic
  leftContent: React.ReactNode;
  rightContent: React.ReactNode;

  // Optional: external collapse state control (for FloatingMenu position + resize)
  externalCollapseState?: {
    leftCollapsed: boolean;
    rightCollapsed: boolean;
    toggleLeft: () => void;
    toggleRight: () => void;
    swapPanels?: () => void;
    handleResize?: (newWidth: number) => void;
  };
}

export const TwoColumnLayout: React.FC<TwoColumnLayoutProps> = ({
  header,
  floatingMenu,
  leftContent,
  rightContent,
  externalCollapseState,
  whiteboardOrigin,
}) => {
  // Use external collapse state if provided, otherwise use internal
  const internalCollapseState = useTwoColumnCollapse();
  const collapseState = externalCollapseState || internalCollapseState;

  // Drag state for resize handle
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Throttled mouse move handler (30fps)
  const handleMouseMove = useCallback(
    throttle((e: MouseEvent) => {
      if (!containerRef.current || !collapseState.handleResize) return;

      const containerRect = containerRef.current.getBoundingClientRect();
      const newLeftWidth = ((e.clientX - containerRect.left) / containerRect.width) * 100;

      collapseState.handleResize(newLeftWidth);
    }, 33), // 30fps
    [collapseState.handleResize]
  );

  // Mouse up handler
  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Drag start handler
  const handleDragStart = useCallback(() => {
    setIsDragging(true);
  }, []);

  const { containerRef: swipeContainerRef, swipeHandlers } = useSwipePanels({
    isVerticalMode: collapseState.leftCollapsed !== collapseState.rightCollapsed,
    leftCollapsed: collapseState.leftCollapsed,
    rightCollapsed: collapseState.rightCollapsed,
    onSwap: collapseState.swapPanels,
  });

  // Effect to add/remove global event listeners during drag
  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove as EventListener);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      return () => {
        document.removeEventListener('mousemove', handleMouseMove as EventListener);
        document.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
    }
  }, [isDragging, handleMouseMove, handleMouseUp]);

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* Background provided by parent ScreenLayout - no duplicate rendering */}

      {/* Content wrapper - fills absolute container */}
      <div className="relative z-10 w-full h-full flex flex-col">
        {/* Optional Header */}
        {header}

        {/* FloatingMenu - Position managed by useFloatingMenuPosition hook */}
        <FloatingMenu
          {...floatingMenu}
          leftPanelCollapsed={collapseState.leftCollapsed}
          rightPanelCollapsed={collapseState.rightCollapsed}
          onSwapPanels={collapseState.swapPanels}
          whiteboardOrigin={whiteboardOrigin}
        />

        {/* Two-Column Layout - Content-Areas render directly */}
        <div
          ref={(el) => {
            (containerRef as MutableRefObject<HTMLDivElement | null>).current = el;
            swipeContainerRef(el);
          }}
          className="flex flex-1 overflow-hidden relative"
          {...swipeHandlers}
        >
          {leftContent}

          {/* ResizeHandle - only show when both panels are visible */}
          {!collapseState.leftCollapsed && !collapseState.rightCollapsed && collapseState.handleResize && (
            <ResizeHandle
              onDragStart={handleDragStart}
              isDragging={isDragging}
            />
          )}

          {rightContent}
        </div>
      </div>
    </div>
  );
};

export default TwoColumnLayout;
