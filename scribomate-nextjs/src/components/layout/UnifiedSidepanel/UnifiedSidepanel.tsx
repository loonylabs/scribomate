'use client';

// src/components/layout/UnifiedSidepanel/UnifiedSidepanel.tsx
import React, { useState, useEffect, useMemo, createContext, useContext } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { UnifiedSidepanelProps } from './types';
import { TabBar } from '@/components/shared/TabBar';
import { PanelRenderer } from './PanelRenderer';
import { LAYOUT_CONFIG } from '@/lib/config/layout.config';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { cn } from '@/lib/utils';

const MOBILE_MEDIA_QUERY = `(max-width: ${LAYOUT_CONFIG.mobileBreakpoint - 1}px)`;

/**
 * Context exposing the sidepanel's `onToggleCollapse` callback to deeply-nested
 * tab content (e.g. ExportStudio) so mobile back-navigation can collapse the
 * right panel back to the left column without prop drilling.
 */
interface SidepanelCollapseContextValue {
  onCollapse?: () => void;
  /** Collapse the sidepanel AND reset the active tab to the config default. Used by mobile back-nav. */
  onExitToDefault?: () => void;
}
const SidepanelCollapseContext = createContext<SidepanelCollapseContextValue>({});
export function useSidepanelCollapse(): SidepanelCollapseContextValue {
  return useContext(SidepanelCollapseContext);
}

export const UnifiedSidepanel: React.FC<UnifiedSidepanelProps> = ({
  config,
  data,
  behaviors,
  onDataUpdate,
  onTabChange,
  metadata,
  isCollapsed = false,
  onToggleCollapse,
  otherPanelCollapsed = false,
  width,
  hideHeader = false,
  variant = 'card',
  hideTabsWhenSingle = false,
  activeTab: controlledActiveTab,
}) => {
  const isFlush = variant === 'flush';

  // Support both controlled and uncontrolled mode
  const isControlled = controlledActiveTab !== undefined;
  const [internalActiveTab, setInternalActiveTab] = useState<string>(config.defaultTab);

  // Determine the effective active tab
  const activeTab = isControlled ? controlledActiveTab : internalActiveTab;

  // Sync internal state with defaultTab changes (uncontrolled mode only)
  useEffect(() => {
    if (!isControlled && config.defaultTab !== internalActiveTab) {
      setInternalActiveTab(config.defaultTab);
    }
  }, [config.defaultTab, isControlled]);

  const handleTabChange = (tabId: string) => {
    // In uncontrolled mode, update internal state
    if (!isControlled) {
      setInternalActiveTab(tabId);
    }
    // Always notify parent
    onTabChange?.(tabId);
    behaviors?.onTabChange?.(tabId);
  };

  // Filter visible tabs
  const visibleTabs = useMemo(() => {
    if (!config.tabVisibility) return config.tabs;

    const filtered: Record<string, any> = {};
    Object.entries(config.tabs).forEach(([key, tabConfig]) => {
      const rule = config.tabVisibility?.[key];
      const isVisible = typeof rule === 'function' ? rule() : (rule !== false);
      if (isVisible) {
        filtered[key] = tabConfig;
      }
    });
    return filtered;
  }, [config.tabs, config.tabVisibility]);

  const currentPanelConfig = config.panels[activeTab];
  const currentPanelData = data[activeTab];

  // Determine if tabs should be shown
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const activeTabConfig = config.tabs[activeTab];
  const hideForMobile = isMobile && activeTabConfig?.hideTabsOnMobile === true;
  const tabCount = Object.keys(visibleTabs).length;
  const shouldShowTabs = !hideForMobile && (!hideTabsWhenSingle || tabCount > 1);

  // Collapsed View
  if (isCollapsed) {
    const activeTabConfig = config.tabs[activeTab];
    return (
      <div
        className="hidden md:flex flex-col items-center h-full border-l border-border/40 bg-background py-6 w-0 min-w-0 md:w-[var(--collapsed-width)] md:min-w-[var(--collapsed-width)]"
        style={{ '--collapsed-width': `${LAYOUT_CONFIG.twoColumn.collapsedWidth}px` } as React.CSSProperties}
      >
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="mb-6 p-2 rounded-full border bg-highlight border-border/50 hover:border-violet-500/50 transition-all duration-300"
          >
            <ChevronLeft className="w-6 h-6 text-text-muted" />
          </button>
        )}
        <div className="flex-1 flex flex-col items-center justify-end pb-6">
          <div
            className="text-text-muted font-bold tracking-widest uppercase text-[10px] whitespace-nowrap"
            style={{ writingMode: 'vertical-lr', textOrientation: 'mixed' }}
          >
            {activeTabConfig?.defaultLabel || 'Panel'}
          </div>
        </div>
      </div>
    );
  }

  // Expanded View
  const containerStyle = otherPanelCollapsed
    ? { flex: 1 } // Fill remaining space if other panel is collapsed
    : { width: width ? `${width}%` : undefined }; // Respect explicit width otherwise

  const handleExitToDefault = () => {
    // Reset active tab to the FIRST visible tab (not config.defaultTab — that can be a
    // context-dependent tab like 'story' after generation). Mobile back should always
    // return to the primary/first tab (e.g. Chat).
    const firstTabId = Object.keys(visibleTabs)[0] ?? config.defaultTab;
    if (!isControlled) {
      setInternalActiveTab(firstTabId);
    }
    if (activeTab !== firstTabId) {
      onTabChange?.(firstTabId);
      behaviors?.onTabChange?.(firstTabId);
    }
    onToggleCollapse?.();
  };

  return (
    <SidepanelCollapseContext.Provider value={{ onCollapse: onToggleCollapse, onExitToDefault: handleExitToDefault }}>
    <div
      className={cn(
        'relative flex flex-col h-full min-w-0',
        isFlush && 'bg-background'
      )}
      style={containerStyle}
    >
      {/* Collapse Button */}
      {onToggleCollapse && !otherPanelCollapsed && (
        <button
          onClick={onToggleCollapse}
          className="absolute left-4 z-20 w-10 h-10 rounded-full border bg-highlight border-border/50 shadow-lg flex items-center justify-center hover:border-violet-500/50 transition-all duration-300"
          style={{ top: LAYOUT_CONFIG.twoColumn.topOffset }}
        >
          <ChevronRight className="w-6 h-6 text-text-muted" />
        </button>
      )}

      {/* Container - Card or Flush variant */}
      <div className={cn(
        'flex-1 flex flex-col overflow-hidden',
        isFlush
          ? 'bg-background'
          : 'm-6 rounded-3xl border-2 border-border bg-panel shadow-xl'
      )}>
        {/* Header - with left padding for collapse button */}
        {(!hideHeader && (metadata?.title || metadata?.badge)) && (
          <div className="h-16 flex items-center justify-between pl-16 pr-8 border-b border-border bg-header shrink-0">
            {metadata?.title && (
              <h2 className="font-serif font-bold text-lg text-text-primary tracking-tight">
                {metadata.title}
              </h2>
            )}
            {metadata?.badge && <div>{metadata.badge}</div>}
          </div>
        )}

        {/* TabBar - conditionally shown */}
        {shouldShowTabs && (
          <TabBar
            tabs={visibleTabs}
            activeTab={activeTab}
            onTabChange={handleTabChange}
            styling={config.tabStyling}
          />
        )}

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto">
          {currentPanelConfig ? (
            <PanelRenderer
              config={currentPanelConfig}
              data={currentPanelData}
              onUpdate={onDataUpdate}
              behaviors={behaviors}
              metadata={metadata}
            />
          ) : (
            <p className="p-4 text-red-500">No panel configuration for active tab: {activeTab}</p>
          )}
        </div>

        {/* Footer */}
        {metadata?.footer && (
          <div className="p-6 border-t border-border/40 bg-highlight">
            {metadata.footer}
          </div>
        )}
      </div>
    </div>
    </SidepanelCollapseContext.Provider>
  );
};

export default UnifiedSidepanel;
