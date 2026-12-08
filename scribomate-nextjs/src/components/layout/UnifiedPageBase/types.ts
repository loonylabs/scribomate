// src/components/layout/UnifiedPageBase/types.ts

/**
 * Configuration for UnifiedPageBase component
 * Controls scroll behavior, header visibility, and other layout options
 */
export interface PageBaseConfig {
  /**
   * Whether to hide the header in expanded state
   * Useful when the content component has its own header
   * @default false
   */
  hideHeader?: boolean;

  /**
   * Whether to disable default scrolling
   * Enable this when the content component handles its own scrolling
   * (e.g., for auto-scroll functionality)
   * @default false
   */
  disableScroll?: boolean;
}

/**
 * Behavioral hooks for UnifiedPageBase
 * Allows features to inject custom behavior without modifying the component
 */
export interface PageBaseBehaviors {
  /**
   * Called when content is scrolled
   */
  onContentScroll?: (event: React.UIEvent<HTMLDivElement>) => void;

  /**
   * Called when the panel is collapsed/expanded
   */
  onCollapseToggle?: (isCollapsed: boolean) => void;
}
