// src/components/shared/TabBar/types.ts
/**
 * Shared TabBar types for unified tab navigation across modules
 */
import type { LucideIcon } from 'lucide-react';

export interface TabConfig {
  /** Lucide icon component or string name */
  icon: string | LucideIcon;
  /** i18n translation key */
  labelKey: string;
  /** Fallback label if translation is missing */
  defaultLabel: string;
}

export interface TabBarProps<T extends string> {
  /** Configuration object mapping tab keys to their display properties */
  tabs: Record<T, TabConfig>;

  /** Currently active tab key */
  activeTab: T;

  /** Callback when tab is changed */
  onTabChange: (tab: T) => void;

  /** Optional styling configuration */
  styling?: TabStyling;
}

export interface TabStyling {
  /** Use full width tabs with flex-1 (default: true) */
  fullWidth?: boolean;

  /** Border thickness in pixels (default: 4) */
  borderThickness?: 2 | 4;

  /** Use gradient text effect on active tab (default: true) */
  useGradientText?: boolean;

  /** Background color for container */
  containerBackground?: 'light' | 'dark';
}

/** Default styling values */
export const DEFAULT_TAB_STYLING: Required<TabStyling> = {
  fullWidth: true,
  borderThickness: 4,
  useGradientText: true,
  containerBackground: 'light',
};
