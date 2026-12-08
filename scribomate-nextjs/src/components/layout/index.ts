// Layout Components Index - Phase 3 Complete

// Core Layout
export { ScreenLayout } from './ScreenLayout';
export { TwoColumnLayout } from './TwoColumnLayout';
export type { TwoColumnLayoutProps } from './TwoColumnLayout';

// Layout Parts
export { Header } from './Header';
export { Footer } from './Footer';
export { CustomNavigationHeader } from './CustomNavigationHeader';
export type { CustomNavigationHeaderProps } from './CustomNavigationHeader';
export { CollapsiblePanel } from './CollapsiblePanel';
export type { CollapsiblePanelProps } from './CollapsiblePanel';
export { ResizeHandle } from './ResizeHandle';
export type { ResizeHandleProps } from './ResizeHandle';

// FloatingMenu
export { FloatingMenu, MenuBadge, NavigationDropdown } from './FloatingMenu';
export type { FloatingMenuProps, MenuBadgeProps, NavigationDropdownProps } from './FloatingMenu';

// UnifiedPageBase
export { UnifiedPageBase } from './UnifiedPageBase';
export type { UnifiedPageBaseProps } from './UnifiedPageBase';
export type { PageBaseConfig, PageBaseBehaviors } from './UnifiedPageBase';

// UnifiedSidepanel (Week 10)
export {
  UnifiedSidepanel,
  PanelRenderer,
  EntityPanelRenderer,
  ConversationPanelRenderer,
  JsonViewRenderer,
  ImportExportRenderer,
} from './UnifiedSidepanel';
export type {
  UnifiedSidepanelProps,
  PanelRendererProps,
  SidepanelConfig,
  SidepanelBehaviors,
  PanelConfig,
  PanelRenderStrategy,
  EntityPanelConfig,
  EntityTypeConfig,
} from './UnifiedSidepanel';

// Hooks
export { useTwoColumnCollapse } from './hooks/useTwoColumnCollapse';
export type { TwoColumnCollapseConfig, TwoColumnCollapseState } from './hooks/useTwoColumnCollapse';
export { useFloatingMenuPosition } from './hooks/useFloatingMenuPosition';
export type { FloatingMenuPositionConfig, MenuPosition, CollapsedSide } from './hooks/useFloatingMenuPosition';
