/**
 * Tests for EPUB Page Management Logic
 *
 * Tests page operations (add, delete, reorder, renumber) that are
 * implemented in the useEpubPageLayout hook. These tests validate
 * the pure logic independent of React state.
 *
 * @since KDP EPUB Publishing Feature v2.0 (Story 2)
 */

import { describe, test, expect } from 'vitest';
import type { EpubPage, EpubBookLayout } from '@/shared/types/tti.layout.types';

// ─── Helpers ──────────────────────────────────────────────

function createPage(id: string, pageNumber: number, template: 'image-top' | 'text-only' = 'text-only'): EpubPage {
  return {
    id,
    pageNumber,
    template,
    text: `Text for page ${id}`,
    sectionId: 'section-1',
    imageUrl: template === 'image-top' ? `https://example.com/${id}.jpg` : undefined,
    momentId: template === 'image-top' ? `moment-${id}` : undefined,
  };
}

function createLayout(pages: EpubPage[]): EpubBookLayout {
  return {
    pages,
    updatedAt: new Date().toISOString(),
    autoSplitVersion: 1,
  };
}

// Simulate hook logic: renumber after mutations
function renumberPages(pages: EpubPage[]): EpubPage[] {
  return pages.map((page, index) => ({ ...page, pageNumber: index + 1 }));
}

// Simulate deletePage logic
function deletePage(layout: EpubBookLayout, pageId: string): EpubBookLayout {
  const filtered = layout.pages.filter((p) => p.id !== pageId);
  return {
    ...layout,
    pages: renumberPages(filtered),
    updatedAt: new Date().toISOString(),
  };
}

// Simulate addPageAfter logic
function addPageAfter(layout: EpubBookLayout, afterPageId: string): EpubBookLayout {
  const afterIndex = layout.pages.findIndex((p) => p.id === afterPageId);
  if (afterIndex === -1) return layout;

  const afterPage = layout.pages[afterIndex];
  const newPage: EpubPage = {
    id: `new-${Date.now()}`,
    pageNumber: 0,
    template: 'text-only',
    text: '',
    sectionId: afterPage.sectionId,
  };

  const newPages = [...layout.pages];
  newPages.splice(afterIndex + 1, 0, newPage);

  return {
    ...layout,
    pages: renumberPages(newPages),
    updatedAt: new Date().toISOString(),
  };
}

// Simulate reorderPages logic
function reorderPages(layout: EpubBookLayout, pageIds: string[]): EpubBookLayout {
  const pageMap = new Map(layout.pages.map((p) => [p.id, p]));
  const reordered = pageIds
    .map((id) => pageMap.get(id))
    .filter((p): p is EpubPage => !!p);

  return {
    ...layout,
    pages: renumberPages(reordered),
    updatedAt: new Date().toISOString(),
  };
}

// ─── Tests ────────────────────────────────────────────────

describe('Page Delete', () => {
  test('removes the target page', () => {
    const layout = createLayout([
      createPage('a', 1),
      createPage('b', 2),
      createPage('c', 3),
    ]);
    const result = deletePage(layout, 'b');
    expect(result.pages).toHaveLength(2);
    expect(result.pages.map((p) => p.id)).toEqual(['a', 'c']);
  });

  test('renumbers remaining pages sequentially', () => {
    const layout = createLayout([
      createPage('a', 1),
      createPage('b', 2),
      createPage('c', 3),
    ]);
    const result = deletePage(layout, 'a');
    expect(result.pages[0].pageNumber).toBe(1);
    expect(result.pages[1].pageNumber).toBe(2);
  });

  test('no-op when page ID not found', () => {
    const layout = createLayout([createPage('a', 1)]);
    const result = deletePage(layout, 'nonexistent');
    expect(result.pages).toHaveLength(1);
  });
});

describe('Page Add After', () => {
  test('inserts a new page after the target', () => {
    const layout = createLayout([
      createPage('a', 1),
      createPage('b', 2),
    ]);
    const result = addPageAfter(layout, 'a');
    expect(result.pages).toHaveLength(3);
    expect(result.pages[0].id).toBe('a');
    expect(result.pages[2].id).toBe('b');
    // New page is in the middle
    expect(result.pages[1].template).toBe('text-only');
    expect(result.pages[1].text).toBe('');
  });

  test('inherits sectionId from the target page', () => {
    const layout = createLayout([
      { ...createPage('a', 1), sectionId: 'sec-42' },
    ]);
    const result = addPageAfter(layout, 'a');
    expect(result.pages[1].sectionId).toBe('sec-42');
  });

  test('page numbers are sequential after insert', () => {
    const layout = createLayout([
      createPage('a', 1),
      createPage('b', 2),
      createPage('c', 3),
    ]);
    const result = addPageAfter(layout, 'b');
    expect(result.pages.map((p) => p.pageNumber)).toEqual([1, 2, 3, 4]);
  });

  test('no-op when target page not found', () => {
    const layout = createLayout([createPage('a', 1)]);
    const result = addPageAfter(layout, 'nonexistent');
    expect(result.pages).toHaveLength(1);
  });
});

describe('Page Reorder', () => {
  test('reorders pages to match the provided ID sequence', () => {
    const layout = createLayout([
      createPage('a', 1),
      createPage('b', 2),
      createPage('c', 3),
    ]);
    const result = reorderPages(layout, ['c', 'a', 'b']);
    expect(result.pages.map((p) => p.id)).toEqual(['c', 'a', 'b']);
  });

  test('renumbers pages after reorder', () => {
    const layout = createLayout([
      createPage('a', 1),
      createPage('b', 2),
      createPage('c', 3),
    ]);
    const result = reorderPages(layout, ['c', 'a', 'b']);
    expect(result.pages.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
  });

  test('skips unknown page IDs', () => {
    const layout = createLayout([
      createPage('a', 1),
      createPage('b', 2),
    ]);
    const result = reorderPages(layout, ['b', 'nonexistent', 'a']);
    expect(result.pages.map((p) => p.id)).toEqual(['b', 'a']);
  });

  test('preserves page content during reorder', () => {
    const pages = [
      { ...createPage('a', 1), text: 'First paragraph' },
      { ...createPage('b', 2, 'image-top'), text: 'Second paragraph' },
    ];
    const layout = createLayout(pages);
    const result = reorderPages(layout, ['b', 'a']);

    expect(result.pages[0].text).toBe('Second paragraph');
    expect(result.pages[0].template).toBe('image-top');
    expect(result.pages[1].text).toBe('First paragraph');
    expect(result.pages[1].template).toBe('text-only');
  });
});

describe('Page Renumber', () => {
  test('assigns 1-based sequential numbers', () => {
    const pages = [
      createPage('a', 99),
      createPage('b', 42),
      createPage('c', 7),
    ];
    const result = renumberPages(pages);
    expect(result.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
  });

  test('handles single page', () => {
    const pages = [createPage('a', 5)];
    const result = renumberPages(pages);
    expect(result[0].pageNumber).toBe(1);
  });

  test('handles empty array', () => {
    const result = renumberPages([]);
    expect(result).toHaveLength(0);
  });
});
