// src/lib/utils/iconHelpers.ts
// Helper to map icon names to Lucide icons

import * as LucideIcons from 'lucide-react';
import { LucideIcon } from 'lucide-react';
import { logger } from '@/lib/logging';

// Map of common MaterialCommunityIcons names to Lucide equivalents
const iconMapping: Record<string, string> = {
  // Navigation
  'chevron-left': 'ChevronLeft',
  'chevron-right': 'ChevronRight',
  'chevron-down': 'ChevronDown',
  'chevron-up': 'ChevronUp',
  'arrow-left': 'ArrowLeft',
  'arrow-right': 'ArrowRight',
  'menu': 'Menu',
  'close': 'X',

  // Common
  'home': 'Home',
  'cog': 'Settings',
  'settings': 'Settings',
  'account': 'User',
  'account-circle': 'UserCircle',
  'logout': 'LogOut',
  'login': 'LogIn',

  // Files & Documents
  'file': 'File',
  'file-document': 'FileText',
  'folder': 'Folder',
  'book': 'Book',
  'book-open': 'BookOpen',
  'notebook': 'Notebook',

  // Actions
  'plus': 'Plus',
  'minus': 'Minus',
  'check': 'Check',
  'check-circle': 'CheckCircle',
  'close-circle': 'XCircle',
  'delete': 'Trash2',
  'pencil': 'Pencil',
  'content-save': 'Save',
  'download': 'Download',
  'upload': 'Upload',
  'refresh': 'RefreshCw',

  // Content
  'message': 'MessageSquare',
  'comment': 'MessageCircle',
  'chat': 'MessageSquare',
  'information': 'Info',
  'alert': 'AlertTriangle',
  'alert-circle': 'AlertCircle',

  // Media
  'image': 'Image',
  'camera': 'Camera',
  'play': 'Play',
  'pause': 'Pause',
  'volume-high': 'Volume2',
  'volume-off': 'VolumeX',

  // Data
  'chart-bar': 'BarChart3',
  'chart-line': 'LineChart',
  'database': 'Database',
  'code-tags': 'Code',

  // Theme
  'moon-waning-crescent': 'Moon',
  'white-balance-sunny': 'Sun',
  'weather-sunny': 'Sun',
  'brightness-6': 'SunMoon',

  // Social
  'github': 'Github',
  'linkedin': 'Linkedin',
  'twitter': 'Twitter',

  // Misc
  'star': 'Star',
  'heart': 'Heart',
  'eye': 'Eye',
  'eye-off': 'EyeOff',
  'lock': 'Lock',
  'lock-open': 'Unlock',
  'magnify': 'Search',
  'filter': 'Filter',
  'sort': 'ArrowUpDown',
  'dots-vertical': 'MoreVertical',
  'dots-horizontal': 'MoreHorizontal',
  'link': 'Link',
  'share': 'Share2',
  'copy': 'Copy',
  'clipboard': 'Clipboard',
  'calendar': 'Calendar',
  'clock': 'Clock',
  'bell': 'Bell',
  'email': 'Mail',
  'phone': 'Phone',
  'map-marker': 'MapPin',
  'globe': 'Globe',
};

/**
 * Convert a MaterialCommunityIcons name to its Lucide equivalent
 */
export function mapIconName(mciName: string): string {
  // Check direct mapping
  if (iconMapping[mciName]) {
    return iconMapping[mciName];
  }

  // Try to convert kebab-case to PascalCase
  const pascalCase = mciName
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  return pascalCase;
}

/**
 * Get a Lucide icon component by name
 * Falls back to HelpCircle if icon not found
 */
export function getLucideIcon(name: string): LucideIcon {
  const mappedName = mapIconName(name);

  // Try to get the icon from Lucide
  const IconComponent = (LucideIcons as unknown as Record<string, LucideIcon>)[mappedName];

  if (IconComponent) {
    return IconComponent;
  }

  // Fallback to HelpCircle
  logger.warn('Icon not found in Lucide, using HelpCircle', {
    context: 'IconHelper',
    name,
    mappedName,
  });
  return LucideIcons.HelpCircle;
}

/**
 * Get icon component from string name or return the component directly
 * Supports both string icon names and LucideIcon components
 */
export function getIconComponent(icon: string | LucideIcon): LucideIcon {
  if (typeof icon === 'string') {
    return getLucideIcon(icon);
  }
  return icon;
}

export default getLucideIcon;
