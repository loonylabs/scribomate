// src/lib/config/layout.config.ts
/**
 * Central layout configuration for Two-Column layouts
 * - Defines default widths, limits, and magic numbers
 * - Feature-specific overrides for different screens
 * - Single source of truth for layout constants
 */

export const LAYOUT_CONFIG = {
  /** Mobile breakpoint in px — matches Tailwind's `lg:` (1024px). Below this, right panel auto-collapses and ExportStudio switches to master-detail-push layout. */
  mobileBreakpoint: 1024,
  twoColumn: {
    defaults: {
      leftWidth: 60,     // Default left panel width in %
      rightWidth: 40,    // Default right panel width in %
      minLeftWidth: 30,  // Minimum left panel width in %
      maxLeftWidth: 70,  // Maximum left panel width in %
    },
    collapsedWidth: 48, // Width of collapsed panel in px (compact for vertical FloatingMenu)
    /**
     * Top offset for floating elements (FloatingMenu, Collapse Buttons)
     * Single source of truth - change here to adjust all floating elements
     */
    topOffset: 1, // Distance from top edge in px (minimal for maximum content visibility)
    floatingMenu: {
      gapPercentage: 4,  // Gap for FloatingMenu positioning
      verticalTopOffset: 80, // Top offset for vertical menu in px (needs more space for vertical text)
      verticalSideOffset: 8, // Side offset for vertical menu in px
      mobileEdgeOffset: 2, // Distance from screen edge for vertical menu on mobile (no collapsed strip)
    },
  },
  /**
   * Floating Judy avatar (🦊) — bottom-right by default.
   * Single source of truth for Judy/Drawer positioning. When changing values
   * here, also update the Tailwind classes in JudyIcon.tsx and JudyDrawer.tsx
   * (kept in sync as a deliberate dual representation: numeric for the drag
   * hook fallback math, Tailwind for SSR-safe responsive defaults).
   */
  floatingAvatar: {
    desktop: {
      bottom: 24, // bottom-6
      right: 24,  // right-6
    },
    mobile: {
      bottom: 16, // bottom-4 (2 spacing units lower than desktop)
      right: 8,   // right-2  (4 spacing units further right than desktop)
    },
    iconSize: 56,   // w-14 h-14
    drawerGap: 16,  // gap between icon top edge and drawer bottom edge
  },
  autoDisplayMode: {
    enabled: true,                              // Global feature flag
    restoreDebounceDelay: 300,                  // Debounce restore on item selection (ms)
    showRestoreHint: true,                      // Show toast when auto mode activates
  },
} as const;

/**
 * Feature-specific layout overrides
 * Use these when a feature needs different default widths
 */
export const FEATURE_LAYOUTS = {
  bookCreator: {
    leftWidth: 60,  // Standard split for Book Creator
    rightWidth: 40,
  },
  sectionCreator: {
    leftWidth: 60,  // Standard split for Section Creator
    rightWidth: 40,
  },
  whiteboard: {
    leftWidth: 60,  // Standard split for Whiteboard (matches BookCreator)
    rightWidth: 40,
  },
} as const;

/**
 * Feature-specific auto display mode configuration
 * Override global settings for specific features
 */
export const FEATURE_AUTO_DISPLAY_MODES = {
  bookCreator: {
    enabled: true,
  },
  sectionCreator: {
    enabled: true,
  },
} as const;

/**
 * LocalStorage persistence configuration
 * Namespaced to avoid conflicts
 */
export const LAYOUT_PERSISTENCE = {
  keyPrefix: 'scribomate.layout',
  keys: {
    bookCreator: 'book-creator',
    sectionCreator: 'section-creator',
    whiteboard: 'whiteboard',
  },
} as const;

/**
 * Layout utility functions - derived from LAYOUT_CONFIG
 * Use these instead of hardcoding values to maintain DRY principle
 */
export const LAYOUT_UTILS = {
  /**
   * Get collapsed panel width as CSS value
   */
  getCollapsedWidth(): string {
    return `${LAYOUT_CONFIG.twoColumn.collapsedWidth}px`;
  },

  /**
   * Get center offset for collapsed panel (half width)
   * Used for centering FloatingMenu in collapsed column
   */
  getCollapsedCenterOffset(): string {
    return `${LAYOUT_CONFIG.twoColumn.collapsedWidth / 2}px`;
  },

  /**
   * Get complete style object for collapsed panel
   */
  getCollapsedStyle() {
    return { minWidth: this.getCollapsedWidth() };
  },

  /**
   * Get top offset for floating elements (FloatingMenu, Collapse Buttons)
   * Returns numeric value in pixels
   */
  getTopOffset(): number {
    return LAYOUT_CONFIG.twoColumn.topOffset;
  },

  /**
   * Get top offset as Tailwind arbitrary value class
   * Example: "top-[1px]"
   */
  getTopOffsetClass(): string {
    return `top-[${LAYOUT_CONFIG.twoColumn.topOffset}px]`;
  },
} as const;
