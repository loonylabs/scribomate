'use client';

// src/components/shared/TabBar/TabBar.tsx
/**
 * Shared TabBar component with Tailwind CSS
 * Supports configurable styling for consistent tab navigation across modules
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  LucideIcon,
  FileText,
  Users,
  Map,
  Palette,
  MessageSquare,
  BookOpen,
  Settings,
  Home,
  List,
  Grid,
  Layers,
  Eye,
  Edit,
  Trash,
  Plus,
  Minus,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { TabBarProps, DEFAULT_TAB_STYLING } from './types';
import { cn } from '@/lib/utils';

// Icon mapping for string-based icon names
const iconMap: Record<string, LucideIcon> = {
  'file-document': FileText,
  'file-document-outline': FileText,
  'account-group': Users,
  'account-multiple': Users,
  users: Users,
  map: Map,
  'map-marker': Map,
  palette: Palette,
  'format-color-fill': Palette,
  'message-text': MessageSquare,
  'chat': MessageSquare,
  'book-open': BookOpen,
  'book-open-variant': BookOpen,
  settings: Settings,
  cog: Settings,
  home: Home,
  list: List,
  'format-list-bulleted': List,
  grid: Grid,
  'view-grid': Grid,
  layers: Layers,
  eye: Eye,
  'eye-outline': Eye,
  edit: Edit,
  pencil: Edit,
  trash: Trash,
  delete: Trash,
  plus: Plus,
  minus: Minus,
  check: Check,
  close: X,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  'chevron-down': ChevronDown,
};

/**
 * Get icon component from string name or return the component directly
 */
function getIconComponent(icon: string | LucideIcon): LucideIcon {
  if (typeof icon === 'string') {
    return iconMap[icon] || FileText;
  }
  return icon;
}

/**
 * Unified TabBar component combining best features from BookCreator and SectionCreator
 * - Full-width layout option (from BookCreator)
 * - Thick border and gradient text (from SectionCreator)
 * - Configurable styling per module
 */
function TabBar<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  styling = {},
}: TabBarProps<T>) {
  const { t } = useTranslation();

  const {
    fullWidth,
    borderThickness,
    useGradientText,
    containerBackground,
  } = { ...DEFAULT_TAB_STYLING, ...styling };

  // Use modern design system colors - consistent with new Whiteboard design
  const containerBg = 'bg-surface';

  return (
    <div className={cn(
      'flex w-full border-b border-border/40',
      containerBg
    )}>
      {Object.entries(tabs).map(([key, config]) => {
        const isActive = activeTab === key;
        const tabKey = key as T;
        const tabConfig = config as { icon: string | LucideIcon; labelKey: string; defaultLabel: string };
        const IconComponent = getIconComponent(tabConfig.icon);

        return (
          <button
            key={key}
            type="button"
            onClick={() => onTabChange(tabKey)}
            className={cn(
              fullWidth && 'flex-1',
              'flex items-center justify-center gap-1 md:gap-2 px-2 md:px-6 py-1.5 min-w-0',
              'transition-all duration-300 relative',
              borderThickness === 4 ? 'border-b-4' : 'border-b-2',
              isActive
                ? 'border-violet-500 bg-violet-500/[0.04]'
                : 'border-transparent hover:bg-highlight'
            )}
          >
            <IconComponent
              className={cn(
                'w-[18px] h-[18px] transition-colors',
                isActive ? 'text-violet-500' : 'text-text-muted'
              )}
              strokeWidth={isActive ? 2.5 : 1.5}
            />
            <span
              className={cn(
                'transition-colors uppercase text-[10px] font-bold tracking-widest truncate',
                isActive
                  ? 'text-violet-500'
                  : 'text-text-muted group-hover:text-text-secondary'
              )}
            >
              {t(tabConfig.labelKey, tabConfig.defaultLabel)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default TabBar;
export { TabBar };
