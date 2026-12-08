'use client';

// src/components/layout/FloatingMenu/FloatingMenu.tsx
/**
 * Figma-style floating menu for Creator screens
 * - Position toggles: top-left → top-right when panels collapse
 * - Elements: [Menu Dropdown ▼] [Dynamic Text] [Badge]
 * - Integrates with TwoColumnLayout
 * - Smooth animated transitions
 */

import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Menu, ChevronDown, ChevronUp, PanelRight, PanelLeft } from 'lucide-react';
import NavigationDropdown from './NavigationDropdown';
import MenuBadge, { MenuBadgeProps } from './MenuBadge';
import { FloatingReadinessDisplay } from './FloatingReadinessDisplay';
import { useFloatingMenuPosition } from '../hooks/useFloatingMenuPosition';
import { useDraggableVerticalMenu } from '../hooks/useDraggableVerticalMenu';
import { cn } from '@/lib/utils';

export interface FloatingMenuProps {
  // Collapse state (for position toggle)
  leftPanelCollapsed: boolean;
  rightPanelCollapsed: boolean;

  // Swap panels: collapse expanded, expand collapsed (vertical mode toggle)
  onSwapPanels?: () => void;

  // Dynamic content - text OR readinessScore (readinessScore takes precedence)
  text?: string;
  readinessScore?: number; // 0.0 to 1.0 - replaces text when provided

  // Optional elements
  badge?: Omit<MenuBadgeProps, 'visible'>;

  // Whiteboard integration
  whiteboardOrigin?: boolean;

  // Mobile panel-switch nudge: pulses the swap button when the right panel has content worth seeing
  nudgeActive?: boolean;
}

export const FloatingMenu: React.FC<FloatingMenuProps> = ({
  leftPanelCollapsed,
  rightPanelCollapsed,
  onSwapPanels,
  text,
  readinessScore,
  badge,
  whiteboardOrigin,
  nudgeActive = false,
}) => {
  const { t } = useTranslation();
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState({ x: 16, y: 60 });
  const menuRef = useRef<HTMLDivElement>(null);

  // Position toggle logic with dynamic positioning + vertical mode
  const { position, positionStyle, isVertical, collapsedSide } = useFloatingMenuPosition(
    leftPanelCollapsed,
    rightPanelCollapsed
  );

  const { dragTop, isDragging } = useDraggableVerticalMenu(isVertical, collapsedSide, menuRef);
  const mergedStyle = dragTop !== undefined ? { ...positionStyle, top: dragTop } : positionStyle;

  // Toggle dropdown and measure menu position
  const handleToggleDropdown = () => {
    if (!dropdownVisible && menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();

      if (isVertical) {
        // Vertical mode: dropdown opens to the side
        if (collapsedSide === 'left') {
          // Left collapsed: dropdown opens to the right
          setDropdownPosition({
            x: rect.right + 8,
            y: rect.top,
          });
        } else {
          // Right collapsed: dropdown opens to the left
          setDropdownPosition({
            x: rect.left - 240 - 8, // 240px = dropdown min-width
            y: rect.top,
          });
        }
      } else {
        // Horizontal mode: dropdown opens below
        setDropdownPosition({
          x: rect.left,
          y: rect.bottom + 8,
        });
      }

      setDropdownVisible(true);
    } else {
      setDropdownVisible(false);
    }
  };

  // Text rotation for vertical mode (depends on collapsed side)
  const textRotation = collapsedSide === 'left' ? 'rotate-180' : '';

  return (
    <>
      <div
        ref={menuRef}
        className={cn(
          "flex gap-3 items-center shadow-lg backdrop-blur-md",
          "bg-panel border-2 border-border",
          isVertical ? "flex-col rounded-2xl px-0 py-1 lg:px-1.5 lg:py-4" : "rounded-full px-4 py-2",
          dragTop !== undefined ? "touch-none" : ""
        )}
        style={{
          zIndex: 1000,
          transition: isDragging ? 'none' : 'top 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
          ...mergedStyle,
          WebkitBackdropFilter: 'blur(12px)',
          backdropFilter: 'blur(12px)',
        }}
      >
        {/* Menu Dropdown Button */}
        <button
          onClick={handleToggleDropdown}
          className={cn(
            "flex items-center rounded-lg transition-all duration-200",
            "hover:bg-highlight-hover",
            isVertical ? "px-1 py-1 justify-center" : "gap-1 px-2"
          )}
        >
          <Menu className="w-5 h-5 text-violet-500" />
          {/* Chevron only in horizontal mode */}
          {!isVertical && (
            dropdownVisible ? (
              <ChevronUp className="w-4 h-4 text-text-muted" />
            ) : (
              <ChevronDown className="w-4 h-4 text-text-muted" />
            )
          )}
        </button>

        {/* Dynamic Content - Readiness Score or Text */}
        {readinessScore !== undefined ? (
          <FloatingReadinessDisplay
            score={readinessScore}
            mode={isVertical ? 'compact' : 'full'}
            className={isVertical ? textRotation : undefined}
          />
        ) : text ? (
          isVertical ? (
            <div
              className={cn(
                "text-xs font-medium text-text-secondary",
                textRotation
              )}
              style={{
                writingMode: 'vertical-lr',
                textOrientation: 'mixed',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxHeight: 'calc(100vh - 200px)',
              }}
            >
              {text}
            </div>
          ) : (
            <span className="text-[10px] font-mono font-medium text-text-muted uppercase tracking-wider flex-1 whitespace-nowrap overflow-hidden text-ellipsis">
              {text}
            </span>
          )
        ) : null}

        {/* Panel Toggle Button - only in vertical mode */}
        {isVertical && collapsedSide && onSwapPanels && (
          <button
            onClick={onSwapPanels}
            data-tour="whiteboard-sidepanel-toggle"
            className={cn(
              "flex items-center justify-center rounded-lg transition-all duration-200",
              "hover:bg-highlight-hover p-1",
              nudgeActive && "animate-nudge-ping"
            )}
            title={collapsedSide === 'left'
              ? t('layout.floatingMenu.showLeftPanel', 'Show left panel')
              : t('layout.floatingMenu.showRightPanel', 'Show right panel')}
          >
            {collapsedSide === 'left' ? (
              <PanelLeft className="w-5 h-5 text-violet-500" />
            ) : (
              <PanelRight className="w-5 h-5 text-violet-500" />
            )}
          </button>
        )}

        {/* Badge (optional) - Hidden in vertical mode for now */}
        {badge && !isVertical && (
          <div className="ml-auto">
            <MenuBadge {...badge} visible={true} />
          </div>
        )}
      </div>

      {/* Navigation Dropdown */}
      <NavigationDropdown
        visible={dropdownVisible}
        onClose={() => setDropdownVisible(false)}
        anchorPosition={dropdownPosition}
        whiteboardOrigin={whiteboardOrigin}
      />
    </>
  );
};

export default FloatingMenu;
