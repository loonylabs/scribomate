'use client';

// src/components/layout/UnifiedPageBase/UnifiedPageBase.tsx
import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LAYOUT_CONFIG } from '@/lib/config/layout.config';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { PageBaseConfig, PageBaseBehaviors } from './types';

export interface UnifiedPageBaseProps {
  isCollapsed: boolean;
  otherPanelCollapsed: boolean;
  width: number; // Percentage width
  onToggleCollapse: () => void;
  children: React.ReactNode;
  config?: PageBaseConfig;
  behaviors?: PageBaseBehaviors;
  metadata?: {
    title?: string;
    subtitle?: string;
    badge?: React.ReactNode;
  };
  panelSide?: 'left' | 'right';
  hideHeader?: boolean;
  disableScroll?: boolean;
  className?: string;
  /** Wrap content in a glass-morphism container with margin and rounded corners */
  useGlassContainer?: boolean;
}

export const UnifiedPageBase: React.FC<UnifiedPageBaseProps> = ({
  isCollapsed,
  otherPanelCollapsed,
  width,
  onToggleCollapse,
  children,
  config,
  behaviors,
  metadata,
  panelSide = 'left',
  hideHeader = false,
  disableScroll = false,
  className,
  useGlassContainer = false,
}) => {
  const isMobile = useMediaQuery('(max-width: 1023px)');

  const effectiveHideHeader = config?.hideHeader ?? hideHeader;
  const effectiveDisableScroll = config?.disableScroll ?? disableScroll;

  const collapsedWidthPx = `${LAYOUT_CONFIG.twoColumn.collapsedWidth}px`;

  // Mobile: no inline styles — CSS handles absolute positioning + translateX
  // Desktop: current width/flex logic unchanged
  const widthStyle: React.CSSProperties = isMobile
    ? {}
    : isCollapsed
      ? { '--collapsed-width': collapsedWidthPx } as React.CSSProperties
      : {
          width: otherPanelCollapsed ? undefined : `${width}%`,
          flex: otherPanelCollapsed ? 1 : undefined,
        };

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    behaviors?.onContentScroll?.(event);
  };

  const handleCollapseToggle = () => {
    onToggleCollapse();
    behaviors?.onCollapseToggle?.(!isCollapsed);
  };

  const buttonClasses = cn(
    'p-2 rounded-full border shadow-sm transition-all duration-300',
    'bg-highlight',
    'border-border/50',
    'hover:border-violet-500/50',
    'text-text-muted hover:text-text-primary'
  );

  const CollapseIcon = () => {
    if (panelSide === 'left') {
      return isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />;
    }
    return isCollapsed ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />;
  };

  // Explicit translate for both states — CSS transitions need a defined from/to value.
  // Direct classes (no max-lg: prefix) + lg:translate-x-0 desktop reset.
  const mobileSlidedClass = isCollapsed
    ? (panelSide === 'left' ? '-translate-x-full' : 'translate-x-full')
    : 'translate-x-0';

  return (
    <div
      className={cn(
        'h-full flex flex-col min-w-0 bg-background',

        // MOBILE: absolute full-width, slide via translateX
        'absolute inset-0',
        'transition-transform duration-300 ease-in-out',
        mobileSlidedClass,

        // DESKTOP (lg+): reset transform, revert to relative flex child
        'lg:translate-x-0',
        'lg:relative lg:inset-auto',
        'lg:transition-all lg:duration-300 lg:ease-in-out',
        isCollapsed && 'lg:w-[var(--collapsed-width)] lg:min-w-[var(--collapsed-width)]',

        className
      )}
      style={widthStyle}
    >
      {/* Desktop collapsed sidebar (lg+ only) */}
      {isCollapsed && (
        <div className="hidden lg:flex flex-col items-center justify-between h-full py-6 border-r border-border/40 bg-background">
          <button
            onClick={handleCollapseToggle}
            className={buttonClasses}
          >
            <CollapseIcon />
          </button>
          {metadata?.title && (
            <div className="flex-1 flex flex-col items-center justify-end pb-6">
              <div
                className="text-text-muted font-bold tracking-widest uppercase text-[10px] whitespace-nowrap"
                style={{
                  writingMode: 'vertical-lr',
                  textOrientation: 'mixed',
                  transform: 'rotate(180deg)'
                }}
              >
                {metadata.title}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Content: always mounted so slide-in has no flash.
          On desktop, hidden via lg:hidden when collapsed (sidebar shows instead). */}
      <div className={cn('flex flex-col h-full overflow-hidden', isCollapsed && 'lg:hidden')}>

        {/* Collapse button: desktop only — mobile uses FloatingMenu swap */}
        {!otherPanelCollapsed && (
          <button
            onClick={handleCollapseToggle}
            className={cn(
              buttonClasses,
              'hidden lg:flex absolute z-20 w-10 h-10 items-center justify-center shadow-lg',
              panelSide === 'left' ? 'right-4' : 'left-4'
            )}
            style={{ top: LAYOUT_CONFIG.twoColumn.topOffset }}
          >
            <CollapseIcon />
          </button>
        )}

        {/* Optional Header (Title/Subtitle/Badge) */}
        {(!effectiveHideHeader && (metadata?.title || metadata?.subtitle || metadata?.badge)) && (
          <div className="flex items-center px-8 py-6 border-b border-border/40 bg-background/80 backdrop-blur-md">
            <div className="flex-1">
              {metadata?.title && (
                <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
                  {metadata.title}
                </h2>
              )}
              {metadata?.subtitle && (
                <p className="text-sm text-text-secondary mt-1 font-light">
                  {metadata.subtitle}
                </p>
              )}
            </div>
            {metadata?.badge && (
              <div className="ml-auto mr-12">
                {metadata.badge}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Content */}
        <div
          className={cn(
            'flex-1 min-w-0',
            effectiveDisableScroll ? 'overflow-hidden' : 'overflow-y-auto',
            useGlassContainer && 'p-6'
          )}
          onScroll={handleScroll}
        >
          {useGlassContainer ? (
            <div className="h-full rounded-3xl bg-surface/50 backdrop-blur-xl border border-border/40 overflow-hidden shadow-2xl">
              {children}
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
};

export default UnifiedPageBase;
