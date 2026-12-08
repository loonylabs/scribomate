// @vitest-environment jsdom
/**
 * useFloatingMenuNavigation Hook Tests
 *
 * Tests the dynamic navigation item generation based on:
 * - Current pathname (hides current route from menu)
 * - Section Creator availability
 * - Back navigation item for Section Creator page
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useFloatingMenuNavigation } from '@/components/layout/hooks/useFloatingMenuNavigation';

// Mock next/navigation
const mockPathname = vi.fn<() => string | null>();
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}));

// Mock role lookup. Book Creator and Section Creator are admin-only surfaces,
// so every existing expectation below describes the ADMIN view unless a test
// overrides the role explicitly.
const mockRole = vi.fn<() => { isAdmin: boolean; isLoading: boolean }>();
vi.mock('@/lib/hooks/useUserRole', () => ({
  useUserRole: () => mockRole(),
  default: () => mockRole(),
}));

describe('useFloatingMenuNavigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname.mockReturnValue('/');
    mockRole.mockReturnValue({ isAdmin: true, isLoading: false });
  });

  describe('base navigation items', () => {
    it('should return all base items when on home page', () => {
      mockPathname.mockReturnValue('/');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      // Home is filtered out (current page)
      expect(result.current.items).toHaveLength(3);
      expect(result.current.items.map((i) => i.id)).toEqual([
        'plot-management',
        'book-creator',
        'settings',
      ]);
      expect(result.current.backItem).toBeNull();
    });

    it('should hide Book Creator when on /book-creator page', () => {
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      // Book Creator is filtered out (current page)
      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
      expect(result.current.items.find((i) => i.id === 'home')).toBeDefined();
      expect(result.current.items.find((i) => i.id === 'settings')).toBeDefined();
    });

    it('should hide Settings when on /settings page', () => {
      mockPathname.mockReturnValue('/settings');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      // Settings is filtered out (current page)
      expect(result.current.items.find((i) => i.id === 'settings')).toBeUndefined();
      expect(result.current.items.find((i) => i.id === 'home')).toBeDefined();
      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeDefined();
    });

    it('should hide Settings when on nested settings page', () => {
      mockPathname.mockReturnValue('/settings/preferences');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      // Settings is filtered out (nested page matches parent)
      expect(result.current.items.find((i) => i.id === 'settings')).toBeUndefined();
    });
  });

  describe('Section Creator availability', () => {
    it('should not show Section Creator when not in Book Creator', () => {
      mockPathname.mockReturnValue('/');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ canAccessSectionCreator: true })
      );

      expect(result.current.items.find((i) => i.id === 'section-creator')).toBeUndefined();
    });

    it('should not show Section Creator in Book Creator when not available', () => {
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ canAccessSectionCreator: false })
      );

      expect(result.current.items.find((i) => i.id === 'section-creator')).toBeUndefined();
    });

    it('should show Section Creator in Book Creator when available (without bookId)', () => {
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ canAccessSectionCreator: true })
      );

      const sectionCreatorItem = result.current.items.find(
        (i) => i.id === 'section-creator'
      );
      expect(sectionCreatorItem).toBeDefined();
      expect(sectionCreatorItem?.variant).toBe('highlighted');
      expect(sectionCreatorItem?.path).toBe('/section-creator');
    });

    it('should include bookId in Section Creator path when provided', () => {
      mockPathname.mockReturnValue('/book-creator');
      const testBookId = 'test-book-123';

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ canAccessSectionCreator: true, bookId: testBookId })
      );

      const sectionCreatorItem = result.current.items.find(
        (i) => i.id === 'section-creator'
      );
      expect(sectionCreatorItem).toBeDefined();
      expect(sectionCreatorItem?.path).toBe(`/section-creator?bookId=${testBookId}`);
    });

    it('should place Section Creator as first item when Book Creator is filtered out', () => {
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ canAccessSectionCreator: true })
      );

      // Section Creator should be first since Book Creator is current page
      expect(result.current.items[0].id).toBe('section-creator');
    });
  });

  describe('back navigation', () => {
    it('should not show back item when not in Section Creator', () => {
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.backItem).toBeNull();
    });

    it('should show back to Book Creator when in Section Creator (without bookId)', () => {
      mockPathname.mockReturnValue('/section-creator');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.backItem).not.toBeNull();
      expect(result.current.backItem?.id).toBe('back-to-book-creator');
      expect(result.current.backItem?.path).toBe('/book-creator');
      expect(result.current.backItem?.variant).toBe('back');
    });

    it('should include bookId in back to Book Creator path when provided', () => {
      mockPathname.mockReturnValue('/section-creator');
      const testBookId = 'test-book-456';

      const { result } = renderHook(() => useFloatingMenuNavigation({ bookId: testBookId }));

      expect(result.current.backItem).not.toBeNull();
      expect(result.current.backItem?.id).toBe('back-to-book-creator');
      expect(result.current.backItem?.path).toBe(`/book-creator?bookId=${testBookId}`);
    });

    it('should show back item on nested Section Creator pages', () => {
      mockPathname.mockReturnValue('/section-creator/step/2');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.backItem).not.toBeNull();
      expect(result.current.backItem?.id).toBe('back-to-book-creator');
    });

    it('should hide Book Creator from items when back item is shown', () => {
      mockPathname.mockReturnValue('/section-creator');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      // Back item replaces Book Creator in the menu
      expect(result.current.backItem).not.toBeNull();
      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
      // Other items should still be present
      expect(result.current.items.find((i) => i.id === 'home')).toBeDefined();
      expect(result.current.items.find((i) => i.id === 'settings')).toBeDefined();
    });
  });

  describe('AI Assistant removal', () => {
    it('should not include AI Assistant in any scenario', () => {
      // Test various pages to ensure AI Assistant is never shown
      const pages = ['/', '/book-creator', '/settings', '/section-creator'];

      for (const page of pages) {
        mockPathname.mockReturnValue(page);

        const { result } = renderHook(() =>
          useFloatingMenuNavigation({ canAccessSectionCreator: true })
        );

        expect(result.current.items.find((i) => i.id === 'ai-assistant')).toBeUndefined();
      }
    });
  });

  describe('whiteboard navigation', () => {
    it('should hide Book Creator when in Whiteboard Conversation', () => {
      mockPathname.mockReturnValue('/whiteboard/conversation');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      // Book Creator should be filtered out in whiteboard routes
      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
      expect(result.current.items.find((i) => i.id === 'home')).toBeDefined();
      expect(result.current.items.find((i) => i.id === 'settings')).toBeDefined();
      expect(result.current.backItem).toBeNull();
    });

    it('should hide Book Creator when in Whiteboard Extraction', () => {
      mockPathname.mockReturnValue('/whiteboard/extraction');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      // Book Creator should be filtered out in whiteboard routes
      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
      expect(result.current.items.find((i) => i.id === 'home')).toBeDefined();
      expect(result.current.items.find((i) => i.id === 'settings')).toBeDefined();
    });

    it('should show back to Conversation when in Whiteboard Extraction (without bookId)', () => {
      mockPathname.mockReturnValue('/whiteboard/extraction');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.backItem).not.toBeNull();
      expect(result.current.backItem?.id).toBe('back-to-whiteboard-conversation');
      expect(result.current.backItem?.path).toBe('/whiteboard/conversation');
      expect(result.current.backItem?.variant).toBe('back');
    });

    it('should include bookId in back to Conversation path when provided', () => {
      mockPathname.mockReturnValue('/whiteboard/extraction');
      const testBookId = 'test-book-789';

      const { result } = renderHook(() => useFloatingMenuNavigation({ bookId: testBookId }));

      expect(result.current.backItem).not.toBeNull();
      expect(result.current.backItem?.id).toBe('back-to-whiteboard-conversation');
      expect(result.current.backItem?.path).toBe(`/whiteboard/conversation?bookId=${testBookId}`);
    });

    it('should not show back item in other Whiteboard pages', () => {
      const whiteboardPages = [
        '/whiteboard',
        '/whiteboard/conversation',
        '/whiteboard/decomposition',
        '/whiteboard/dialog',
      ];

      for (const page of whiteboardPages) {
        mockPathname.mockReturnValue(page);

        const { result } = renderHook(() => useFloatingMenuNavigation());

        expect(result.current.backItem).toBeNull();
      }
    });

    it('should hide Book Creator in all Whiteboard routes', () => {
      const whiteboardPages = [
        '/whiteboard',
        '/whiteboard/conversation',
        '/whiteboard/extraction',
        '/whiteboard/decomposition',
        '/whiteboard/dialog',
        '/whiteboard/strategy-selection',
        '/whiteboard/wild-ideas',
      ];

      for (const page of whiteboardPages) {
        mockPathname.mockReturnValue(page);

        const { result } = renderHook(() => useFloatingMenuNavigation());

        expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
      }
    });
  });

  describe('whiteboard origin return', () => {
    it('should show "Return to Whiteboard" when in Book Creator and whiteboardOrigin is true (without bookId)', () => {
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ whiteboardOrigin: true })
      );

      const returnItem = result.current.items.find(
        (i) => i.id === 'back-to-whiteboard'
      );
      expect(returnItem).toBeDefined();
      expect(returnItem?.path).toBe('/whiteboard');
      expect(returnItem?.variant).toBe('highlighted');
    });

    it('should include bookId in "Return to Whiteboard" path when provided', () => {
      mockPathname.mockReturnValue('/book-creator');
      const testBookId = 'test-book-whiteboard';

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ whiteboardOrigin: true, bookId: testBookId })
      );

      const returnItem = result.current.items.find(
        (i) => i.id === 'back-to-whiteboard'
      );
      expect(returnItem).toBeDefined();
      expect(returnItem?.path).toBe(`/whiteboard?bookId=${testBookId}`);
      expect(returnItem?.variant).toBe('highlighted');
    });

    it('should NOT show "Return to Whiteboard" when in Book Creator but whiteboardOrigin is false', () => {
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ whiteboardOrigin: false })
      );

      const returnItem = result.current.items.find(
        (i) => i.id === 'back-to-whiteboard'
      );
      expect(returnItem).toBeUndefined();
    });

    it('should NOT show "Return to Whiteboard" when NOT in Book Creator', () => {
      mockPathname.mockReturnValue('/');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ whiteboardOrigin: true })
      );

      const returnItem = result.current.items.find(
        (i) => i.id === 'back-to-whiteboard'
      );
      expect(returnItem).toBeUndefined();
    });
  });

  describe('role gating', () => {
    const asUser = () => mockRole.mockReturnValue({ isAdmin: false, isLoading: false });

    it('should hide Book Creator from a non-admin on any page', () => {
      asUser();
      mockPathname.mockReturnValue('/');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
      // The rest of the menu is untouched
      expect(result.current.items.map((i) => i.id)).toEqual(['plot-management', 'settings']);
    });

    it('should hide Book Creator from a non-admin inside the reader', () => {
      asUser();
      mockPathname.mockReturnValue('/books/abc-123/read');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
    });

    it('should not offer Section Creator to a non-admin even when it is available', () => {
      asUser();
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ canAccessSectionCreator: true, bookId: 'b1' })
      );

      expect(result.current.items.find((i) => i.id === 'section-creator')).toBeUndefined();
    });

    it('should not offer a way back into the Book Creator for a non-admin', () => {
      asUser();
      mockPathname.mockReturnValue('/section-creator');

      const { result } = renderHook(() => useFloatingMenuNavigation({ bookId: 'b1' }));

      expect(result.current.backItem).toBeNull();
    });

    it('should not offer "Return to Whiteboard" via the Book Creator to a non-admin', () => {
      asUser();
      mockPathname.mockReturnValue('/book-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ whiteboardOrigin: true, bookId: 'b1' })
      );

      // The whiteboard is reachable on its own; this entry only exists as a
      // Book Creator affordance and must not leak the surface.
      expect(result.current.items.find((i) => i.id === 'back-to-whiteboard')).toBeUndefined();
    });

    it('should stay closed while the role is still loading', () => {
      mockRole.mockReturnValue({ isAdmin: false, isLoading: true });
      mockPathname.mockReturnValue('/');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeUndefined();
    });

    it('should still show Book Creator to an admin', () => {
      mockRole.mockReturnValue({ isAdmin: true, isLoading: false });
      mockPathname.mockReturnValue('/');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.items.find((i) => i.id === 'book-creator')).toBeDefined();
    });

    it('should keep the World Editor reachable for a non-admin in the Section Creator', () => {
      asUser();
      mockPathname.mockReturnValue('/section-creator');

      const { result } = renderHook(() =>
        useFloatingMenuNavigation({ bookId: 'b1', worldId: 'w1' })
      );

      // World Editor is its own feature and not part of the gated surface
      expect(result.current.items.find((i) => i.id === 'world-editor')).toBeDefined();
    });
  });

  describe('pathname exposure', () => {
    it('should expose current pathname in result', () => {
      mockPathname.mockReturnValue('/test-page');

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.pathname).toBe('/test-page');
    });

    it('should handle null pathname gracefully', () => {
      mockPathname.mockReturnValue(null);

      const { result } = renderHook(() => useFloatingMenuNavigation());

      expect(result.current.pathname).toBeNull();
      // All items should be shown when pathname is null
      expect(result.current.items).toHaveLength(4);
    });
  });
});
