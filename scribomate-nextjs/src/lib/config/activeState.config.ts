/**
 * Active State Configuration
 * Defines styling for active/selected states across components
 * Uses semantic tokens (primary) for consistent theming
 */

/**
 * Active Book Styles
 * Used in RecentBookCard and BookManagementDialog
 */
export const ACTIVE_BOOK_STYLES = {
  /** Container styling based on active state */
  container: {
    /** Active book: violet border with subtle gradient background */
    active: 'border-primary/50 dark:border-primary/70 bg-gradient-to-br from-primary/10 to-transparent',
    /** Inactive book: neutral border with hover effect */
    inactive: 'border-border bg-panel hover:border-primary/30',
  },
  /** "Active" badge styling */
  badge: 'bg-primary/20 text-primary border border-primary/30',
} as const;

/** Type for container state keys */
export type ActiveContainerState = keyof typeof ACTIVE_BOOK_STYLES.container;

/**
 * Helper to get container class based on active state
 */
export function getActiveContainerClass(isActive: boolean): string {
  return isActive ? ACTIVE_BOOK_STYLES.container.active : ACTIVE_BOOK_STYLES.container.inactive;
}
