'use client';

// src/components/layout/hooks/useFloatingMenuNavigation.ts
/**
 * Hook for FloatingMenu dynamic navigation items
 *
 * Features:
 * - Hides current route from menu (don't show "Book Creator" when on /book-creator)
 * - Shows Section Creator when available (in Book Creator with required data)
 * - Route-aware contextual navigation
 * - Removes AI Assistant from menu
 * - Hides the Book Creator / Section Creator surface from non-admins
 *
 * The role check lives in the hook rather than in its options so that no caller
 * can forget to pass it — the menu was the last unguarded way into the Book
 * Creator after the mode selection card was gated (ee419e64c, 27.04.2026).
 */

import { useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { useUserRole } from '@/lib/hooks/useUserRole';
import type { LucideIcon } from 'lucide-react';
import {
  Home,
  BookOpen,
  Settings,
  FileText,
  ArrowLeft,
  PenTool,
  Globe,
  ClipboardList,
} from 'lucide-react';

export interface NavItem {
  id: string;
  path: string;
  labelKey: string; // i18n key
  labelDefault: string; // fallback text
  icon: LucideIcon;
  variant?: 'default' | 'highlighted' | 'back';
}

export interface UseFloatingMenuNavigationOptions {
  /** Whether the Section Creator is accessible (has required book data) */
  canAccessSectionCreator?: boolean;
  /** Whether the current book originated from a Whiteboard session */
  whiteboardOrigin?: boolean;
  /** Current book ID for URL-based navigation (required for Section Creator) */
  bookId?: string | null;
  /** World ID of the current book (for World Editor navigation) */
  worldId?: string | null;
}

export interface UseFloatingMenuNavigationResult {
  /** Filtered navigation items for current context */
  items: NavItem[];
  /** Special back navigation item (if applicable) */
  backItem: NavItem | null;
  /** Current pathname */
  pathname: string | null;
}

/**
 * Base navigation items (always available)
 * Note: AI Assistant removed per requirements
 */
const BASE_NAV_ITEMS: NavItem[] = [
  {
    id: 'home',
    path: '/',
    labelKey: 'floatingMenu.nav.home',
    labelDefault: 'Home',
    icon: Home,
  },
  {
    id: 'plot-management',
    path: '/plot-management',
    labelKey: 'floatingMenu.nav.plotManagement',
    labelDefault: 'Plot Management',
    icon: ClipboardList,
  },
  {
    id: 'book-creator',
    path: '/book-creator',
    labelKey: 'floatingMenu.nav.bookCreator',
    labelDefault: 'Book Creator',
    icon: BookOpen,
  },
  {
    id: 'settings',
    path: '/settings',
    labelKey: 'settings.title',
    labelDefault: 'Settings',
    icon: Settings,
  },
];

/**
 * Section Creator navigation item (conditional)
 * @param bookId - Optional book ID for URL parameter
 */
const createSectionCreatorItem = (bookId?: string | null): NavItem => ({
  id: 'section-creator',
  path: bookId ? `/section-creator?bookId=${bookId}` : '/section-creator',
  labelKey: 'floatingMenu.nav.sectionCreator',
  labelDefault: 'Section Creator',
  icon: FileText,
  variant: 'highlighted',
});

/**
 * Back to Whiteboard Item (conditional for books from whiteboard)
 * @param bookId - Optional book ID for URL parameter
 */
const createBackToWhiteboardItem = (bookId?: string | null): NavItem => ({
  id: 'back-to-whiteboard',
  path: bookId ? `/whiteboard?bookId=${bookId}` : '/whiteboard',
  labelKey: 'floatingMenu.nav.backToWhiteboard',
  labelDefault: 'Return to Whiteboard',
  icon: PenTool,
  variant: 'highlighted',
});

/**
 * Back to Book Creator item (for Section Creator page)
 * @param bookId - Optional book ID for URL parameter
 */
const createBackToBookCreatorItem = (bookId?: string | null): NavItem => ({
  id: 'back-to-book-creator',
  path: bookId ? `/book-creator?bookId=${bookId}` : '/book-creator',
  labelKey: 'floatingMenu.nav.backToBookCreator',
  labelDefault: 'Back to Book Creator',
  icon: ArrowLeft,
  variant: 'back',
});

/**
 * World Editor navigation item (conditional)
 * @param worldId - World ID for URL parameter
 */
const createWorldEditorItem = (worldId: string): NavItem => ({
  id: 'world-editor',
  path: `/world-editor?worldId=${worldId}`,
  labelKey: 'floatingMenu.nav.worldEditor',
  labelDefault: 'World Editor',
  icon: Globe,
  variant: 'highlighted',
});

/**
 * Back to Whiteboard Conversation item (for Whiteboard Extraction page)
 * @param bookId - Optional book ID for URL parameter
 */
const createBackToWhiteboardConversationItem = (bookId?: string | null): NavItem => ({
  id: 'back-to-whiteboard-conversation',
  path: bookId ? `/whiteboard/conversation?bookId=${bookId}` : '/whiteboard/conversation',
  labelKey: 'floatingMenu.nav.backToWhiteboardConversation',
  labelDefault: 'Back to Conversation',
  icon: ArrowLeft,
  variant: 'back',
});

/**
 * Back to World Editor item (for Series Manager page)
 * @param worldId - World ID for URL parameter
 */
const createBackToWorldEditorItem = (worldId: string): NavItem => ({
  id: 'back-to-world-editor',
  path: `/world-editor?worldId=${worldId}`,
  labelKey: 'floatingMenu.nav.backToWorldEditor',
  labelDefault: 'Back to World Editor',
  icon: ArrowLeft,
  variant: 'back',
});

/**
 * Check if a path matches the current pathname
 */
function isCurrentPath(pathname: string | null, itemPath: string): boolean {
  if (!pathname) return false;

  // Exact match for home
  if (itemPath === '/') {
    return pathname === '/';
  }

  // For other paths, check if pathname starts with itemPath
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

/**
 * Hook for dynamic floating menu navigation
 */
export function useFloatingMenuNavigation(
  options: UseFloatingMenuNavigationOptions = {}
): UseFloatingMenuNavigationResult {
  const { canAccessSectionCreator = false, whiteboardOrigin = false, bookId, worldId } = options;
  const pathname = usePathname();
  const { isAdmin, isLoading: isRoleLoading } = useUserRole();

  // Fail closed: while the role is unknown the surface stays hidden, so a
  // non-admin never sees the entry flash in before the role resolves.
  const canUseCreatorSurface = isAdmin && !isRoleLoading;

  const isInBookCreator = pathname?.includes('/book-creator') ?? false;
  const isInSectionCreator = pathname?.includes('/section-creator') ?? false;
  const isInWhiteboard = pathname?.includes('/whiteboard') ?? false;
  const isInWhiteboardExtraction = pathname?.includes('/whiteboard/extraction') ?? false;
  const isInWorldEditor = pathname?.includes('/world-editor') ?? false;
  const isInSeriesManager = pathname?.includes('/series-manager') ?? false;

  // Calculate back item
  const backItem = useMemo<NavItem | null>(() => {
    if (isInSectionCreator && canUseCreatorSurface) {
      return createBackToBookCreatorItem(bookId);
    }
    if (isInWhiteboardExtraction) {
      return createBackToWhiteboardConversationItem(bookId);
    }
    if (isInSeriesManager && worldId) {
      return createBackToWorldEditorItem(worldId);
    }
    return null;
  }, [isInSectionCreator, isInWhiteboardExtraction, isInSeriesManager, bookId, worldId, canUseCreatorSurface]);

  // Calculate navigation items
  const items = useMemo<NavItem[]>(() => {
    const result: NavItem[] = [];

    // Add base items, filtering out current route and redundant items
    for (const item of BASE_NAV_ITEMS) {
      // Skip if this is the current route
      if (isCurrentPath(pathname, item.path)) {
        continue;
      }
      // Skip Book Creator in Section Creator (we have "Back to Book Creator" instead)
      if (isInSectionCreator && item.id === 'book-creator') {
        continue;
      }
      // Skip Book Creator in all Whiteboard routes (separate workflow)
      if (isInWhiteboard && item.id === 'book-creator') {
        continue;
      }
      // Skip Book Creator in World Editor (world can have multiple books)
      if (isInWorldEditor && item.id === 'book-creator') {
        continue;
      }
      // Skip Book Creator in Series Manager (we have "Back to World Editor" instead)
      if (isInSeriesManager && item.id === 'book-creator') {
        continue;
      }
      // Skip Book Creator for non-admins everywhere else (admin-only surface)
      if (!canUseCreatorSurface && item.id === 'book-creator') {
        continue;
      }
      result.push(item);
    }

    // Add Section Creator if in Book Creator and available
    if (isInBookCreator && canAccessSectionCreator && canUseCreatorSurface) {
      // Insert Section Creator after Book Creator position (or at end)
      const bookCreatorIndex = result.findIndex((item) => item.id === 'book-creator');
      const sectionCreatorItem = createSectionCreatorItem(bookId);
      if (bookCreatorIndex >= 0) {
        result.splice(bookCreatorIndex + 1, 0, sectionCreatorItem);
      } else {
        // Book Creator was filtered out (current page), add Section Creator first
        result.unshift(sectionCreatorItem);
      }
    }

    // Add "Return to Whiteboard" if in Book Creator and book originated from Whiteboard
    if (isInBookCreator && whiteboardOrigin && canUseCreatorSurface) {
      // Insert at the beginning or top of the list for visibility
      result.unshift(createBackToWhiteboardItem(bookId));
    }

    // Add World Editor right after Section Creator (or after Book Creator if no Section Creator)
    if ((isInBookCreator || isInSectionCreator) && worldId) {
      const sectionCreatorIndex = result.findIndex((item) => item.id === 'section-creator');
      const worldEditorItem = createWorldEditorItem(worldId);
      if (sectionCreatorIndex >= 0) {
        result.splice(sectionCreatorIndex + 1, 0, worldEditorItem);
      } else {
        // No Section Creator visible - insert after Book Creator or at top
        const bookCreatorIndex = result.findIndex((item) => item.id === 'book-creator');
        if (bookCreatorIndex >= 0) {
          result.splice(bookCreatorIndex + 1, 0, worldEditorItem);
        } else {
          result.unshift(worldEditorItem);
        }
      }
    }

    return result;
  }, [pathname, isInBookCreator, isInSectionCreator, isInWhiteboard, isInWorldEditor, isInSeriesManager, canAccessSectionCreator, whiteboardOrigin, bookId, worldId, canUseCreatorSurface]);

  return {
    items,
    backItem,
    pathname,
  };
}

export default useFloatingMenuNavigation;