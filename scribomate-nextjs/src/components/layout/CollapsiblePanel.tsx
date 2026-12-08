'use client';

// src/components/layout/CollapsiblePanel.tsx
/**
 * Reusable collapsible panel component for TwoColumnLayout
 * - Handles collapse/expand transitions
 * - Shows collapsed icon view when collapsed
 * - Integrates with CollapseButton
 */

import React from 'react';
import { ChevronLeft, ChevronRight, MoreVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface CollapsiblePanelProps {
  // Collapse state
  isCollapsed: boolean;
  otherPanelCollapsed: boolean;
  onToggleCollapse: () => void;
  side: 'left' | 'right';

  // Content
  children: React.ReactNode;

  // Collapsed view
  collapsedIcon?: React.ReactNode;
  collapsedLabel?: string;

  // Styling
  className?: string;
  contentClassName?: string;
}

export const CollapsiblePanel: React.FC<CollapsiblePanelProps> = ({
  isCollapsed,
  otherPanelCollapsed,
  onToggleCollapse,
  side,
  children,
  collapsedIcon,
  collapsedLabel = 'Panel',
  className,
  contentClassName,
}) => {
  // Determine panel width based on state
  const getWidth = () => {
    if (isCollapsed) return 'w-20 min-w-[80px]';
    if (otherPanelCollapsed) return 'flex-1';
    return 'flex-1';
  };

  // Collapse button icon based on side and state
  const CollapseIcon = () => {
    if (side === 'left') {
      return isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />;
    }
    return isCollapsed ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />;
  };

  // Determine button position
  const buttonPosition = side === 'left'
    ? 'right-2'
    : 'left-2';

  return (
    <div
      className={cn(
        'h-full flex flex-col transition-all duration-300 ease-in-out relative',
        'bg-panel',
        side === 'left' ? 'border-r border-border' : 'border-l border-border',
        getWidth(),
        className
      )}
    >
      {/* Collapse Button */}
      <RichTooltip content={isCollapsed ? 'Expand' : 'Collapse'} size="compact">
        <button
          onClick={onToggleCollapse}
          className={cn(
            'absolute top-2 z-20 w-8 h-8 rounded-full',
            'border border-border',
            'bg-card shadow-sm',
            'flex items-center justify-center',
            'hover:bg-highlight transition-colors',
            'text-text-muted hover:text-text-secondary',
            buttonPosition
          )}
        >
          <CollapseIcon />
        </button>
      </RichTooltip>

      {isCollapsed ? (
        // Collapsed view with vertical text
        <div className="flex flex-col items-center justify-center h-full py-4 pt-12">
          <div className="text-purple-500 mb-4">
            {collapsedIcon || <MoreVertical className="w-9 h-9" />}
          </div>
          <div
            className="text-text-secondary font-semibold tracking-widest uppercase text-sm whitespace-nowrap"
            style={{
              writingMode: 'vertical-lr',
              textOrientation: 'mixed',
              transform: 'rotate(180deg)'
            }}
          >
            {collapsedLabel}
          </div>
        </div>
      ) : (
        // Expanded view
        <div className={cn('flex-1 overflow-y-auto pt-12', contentClassName)}>
          {children}
        </div>
      )}
    </div>
  );
};

export default CollapsiblePanel;
