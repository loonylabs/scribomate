// @vitest-environment jsdom
/**
 * useSectionCreatorAvailability Hook Tests
 *
 * Tests the Section Creator availability logic based on:
 * - BookType selection (from ScribomateBookStorageContext)
 * - Section existence (from SectionContext, optional)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSectionCreatorAvailability } from '@/components/layout/hooks/useSectionCreatorAvailability';

// Mock storage context
const mockStorageData = vi.fn();
vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: () => ({
    data: mockStorageData(),
  }),
}));

// Mock section context (safe version)
const mockSectionContext = vi.fn();
vi.mock('@/lib/contexts/SectionContext', () => ({
  useSectionSafe: () => mockSectionContext(),
}));

describe('useSectionCreatorAvailability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: no data
    mockStorageData.mockReturnValue({ book: {} });
    mockSectionContext.mockReturnValue(null);
  });

  describe('hasBookType', () => {
    it('should return false when no book type is set', () => {
      mockStorageData.mockReturnValue({ book: {} });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasBookType).toBe(false);
    });

    it('should return true when book type is set', () => {
      mockStorageData.mockReturnValue({
        book: { bookType: 'novel' },
      });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasBookType).toBe(true);
    });

    it('should handle undefined data gracefully', () => {
      mockStorageData.mockReturnValue(undefined);

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasBookType).toBe(false);
    });
  });

  describe('hasSections', () => {
    it('should return false when SectionContext is not available', () => {
      mockSectionContext.mockReturnValue(null);

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasSections).toBe(false);
    });

    it('should return false when sections array is empty', () => {
      mockSectionContext.mockReturnValue({ sections: [] });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasSections).toBe(false);
    });

    it('should return true when sections exist', () => {
      mockSectionContext.mockReturnValue({
        sections: [{ id: '1', name: 'Section 1' }],
      });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasSections).toBe(true);
    });

    it('should return true with multiple sections', () => {
      mockSectionContext.mockReturnValue({
        sections: [
          { id: '1', name: 'Section 1' },
          { id: '2', name: 'Section 2' },
        ],
      });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasSections).toBe(true);
    });
  });

  describe('canAccess', () => {
    it('should return false when neither bookType nor sections are available', () => {
      mockStorageData.mockReturnValue({ book: {} });
      mockSectionContext.mockReturnValue({ sections: [] });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.canAccess).toBe(false);
    });

    it('should return false when only bookType is set', () => {
      mockStorageData.mockReturnValue({ book: { bookType: 'novel' } });
      mockSectionContext.mockReturnValue({ sections: [] });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.canAccess).toBe(false);
    });

    it('should return false when only sections exist', () => {
      mockStorageData.mockReturnValue({ book: {} });
      mockSectionContext.mockReturnValue({
        sections: [{ id: '1', name: 'Section 1' }],
      });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.canAccess).toBe(false);
    });

    it('should return true when both bookType and sections are available', () => {
      mockStorageData.mockReturnValue({ book: { bookType: 'novel' } });
      mockSectionContext.mockReturnValue({
        sections: [{ id: '1', name: 'Section 1' }],
      });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.canAccess).toBe(true);
    });

    it('should return false when SectionContext is unavailable even with bookType', () => {
      mockStorageData.mockReturnValue({ book: { bookType: 'novel' } });
      mockSectionContext.mockReturnValue(null);

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.canAccess).toBe(false);
      expect(result.current.hasBookType).toBe(true);
      expect(result.current.hasSections).toBe(false);
    });
  });

  describe('all book types', () => {
    const bookTypes = ['childrens_book', 'young_adult', 'novel'];

    it.each(bookTypes)('should recognize %s as valid book type', (bookType) => {
      mockStorageData.mockReturnValue({ book: { bookType } });

      const { result } = renderHook(() => useSectionCreatorAvailability());

      expect(result.current.hasBookType).toBe(true);
    });
  });
});
