// src/components/layout/UnifiedSidepanel/types.ts

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import type { TabStyling as SharedTabStyling } from '@/components/shared/TabBar/types';

// Entity Type Configuration
export interface EntityTypeConfig {
  key: string;
  type: string;
  titleKey: string; // i18n key
  icon: string | LucideIcon; // Lucide icon name or component
  renderPreview?: (data: any) => React.ReactNode;
}

export interface ConversationPanelConfig {
  // Configuration specific to conversation panels
  promptPlaceholder?: string;
  showModelSelector?: boolean;
}

export interface ImportExportAction {
  id: string;
  label: string;
  icon: string | LucideIcon; // Lucide icon name or component
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'danger';
}

// Tab Configuration
export interface TabConfig {
  icon: string | LucideIcon; // Lucide icon name or component
  labelKey: string; // i18n key
  defaultLabel: string; // Fallback label
  /**
   * On mobile viewports (<lg, 1024px), hide the TabBar when this tab is active.
   * The tab takes over the full sidepanel and is expected to provide its own mobile back-navigation
   * (e.g. ExportStudio's master-detail-push). Desktop is unaffected.
   */
  hideTabsOnMobile?: boolean;
}

// Re-export TabStyling from shared
export type TabStyling = SharedTabStyling;

export type TabVisibilityRule = boolean | (() => boolean);

// Panel Configuration
export type PanelRenderStrategy =
  | 'entity'
  | 'conversation'
  | 'json'
  | 'import-export'
  | 'custom';

export interface EntityPanelConfig {
  entities: EntityTypeConfig[]; // Entity types to display
  order: string[]; // Display order
  multiSelectEntities: string[]; // Arrays vs single items
  currentStep?: string; // Highlight current step
  defaultExpanded?: boolean;
  onJumpToStep?: (step: string) => void;
  onUpdateEntity?: (type: string, value: any) => void;
  onRemoveEntity?: (type: string, item: any) => void;
  onReorderEntities?: (type: string, items: any[]) => void;
  footer?: React.ReactNode;
}

export interface PanelConfig {
  renderStrategy: PanelRenderStrategy;
  entityConfig?: EntityPanelConfig;
  conversationConfig?: ConversationPanelConfig;
  customRenderer?: (props: any) => React.ReactNode;
  additionalActions?: ImportExportAction[];
}

// Sidepanel Configuration
export interface SidepanelConfig {
  tabs: Record<string, TabConfig>;
  defaultTab: string;
  tabStyling?: TabStyling;
  tabVisibility?: Record<string, TabVisibilityRule>;
  panels: Record<string, PanelConfig>;
}

// Behavioral Hooks
export interface SidepanelBehaviors {
  onTabChange?: (tab: string) => void;
  onDataChange?: (context: any) => void;
  onUserSelection?: (item: any) => void;
  onAIResponse?: (response: any) => void;
  onReset?: () => Promise<void>;
  custom?: Record<string, (...args: any[]) => any>;
}

// Props interfaces
export interface UnifiedSidepanelProps {
  config: SidepanelConfig;
  data: Record<string, any>;
  behaviors?: SidepanelBehaviors;
  onDataUpdate?: (key: string, value: any) => void;
  onTabChange?: (tab: string) => void;
  metadata?: {
    title?: string;
    badge?: React.ReactNode;
    footer?: React.ReactNode;
  };
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  otherPanelCollapsed?: boolean;
  width?: number;
  hideHeader?: boolean;
  /** Remove the inner card container with margins/border - panel fills the column directly */
  variant?: 'card' | 'flush';
  /** Hide tabs when only one tab exists */
  hideTabsWhenSingle?: boolean;
  /**
   * Controlled active tab - when provided, parent manages tab state.
   * Use together with onTabChange to implement controlled behavior.
   */
  activeTab?: string;
}

export interface PanelRendererProps {
  config: PanelConfig;
  data: any;
  onUpdate?: (key: string, value: any) => void;
  behaviors?: SidepanelBehaviors;
  metadata?: {
    title?: string;
    badge?: React.ReactNode;
    footer?: React.ReactNode;
  };
}
