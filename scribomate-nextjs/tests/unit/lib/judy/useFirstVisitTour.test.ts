// @vitest-environment jsdom
/**
 * useFirstVisitTour Hook Tests
 *
 * Tests the first-visit detection and tour triggering logic.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';

// Mock the dependencies before importing the hook
vi.mock('@/lib/judy', async () => {
  const actual = await vi.importActual('@/lib/judy');
  return {
    ...actual,
    getCacheEntry: vi.fn(),
  };
});

vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 'test-user-123' },
  })),
}));

vi.mock('@/lib/contexts/JudyContext', () => ({
  useJudyOptional: vi.fn(() => ({
    checkRules: vi.fn(),
  })),
}));

import { useFirstVisitTour } from '@/lib/hooks/judy/useFirstVisitTour';
import { getCacheEntry } from '@/lib/judy';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useJudyOptional } from '@/lib/contexts/JudyContext';

describe('useFirstVisitTour', () => {
  const mockGetCacheEntry = getCacheEntry as ReturnType<typeof vi.fn>;
  const mockUseAuth = useAuth as ReturnType<typeof vi.fn>;
  const mockUseJudyOptional = useJudyOptional as ReturnType<typeof vi.fn>;
  const mockCheckRules = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    // Default mocks
    mockUseAuth.mockReturnValue({ user: { id: 'test-user-123' } });
    mockUseJudyOptional.mockReturnValue({ checkRules: mockCheckRules });
    mockGetCacheEntry.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('first visit detection', () => {
    it('should trigger tour when cache is empty (first visit)', async () => {
      mockGetCacheEntry.mockResolvedValue(null);

      renderHook(() => useFirstVisitTour('whiteboard'));

      // Advance past the delay
      await vi.advanceTimersByTimeAsync(1000);

      expect(mockGetCacheEntry).toHaveBeenCalledWith('test-user-123', 'whiteboardFirstVisit');
      expect(mockCheckRules).toHaveBeenCalledWith({
        feature: 'whiteboard',
        isFirstVisit: true,
        trigger: 'pageVisit',
      });
    });

    it('should trigger tour when cache call_count is 0', async () => {
      mockGetCacheEntry.mockResolvedValue({ call_count: 0 });

      renderHook(() => useFirstVisitTour('whiteboard'));

      await vi.advanceTimersByTimeAsync(1000);

      expect(mockCheckRules).toHaveBeenCalledWith({
        feature: 'whiteboard',
        isFirstVisit: true,
        trigger: 'pageVisit',
      });
    });

    it('should NOT trigger tour when cache call_count > 0', async () => {
      mockGetCacheEntry.mockResolvedValue({ call_count: 1 });

      renderHook(() => useFirstVisitTour('book-creator'));

      await vi.advanceTimersByTimeAsync(1000);

      expect(mockGetCacheEntry).toHaveBeenCalled();
      expect(mockCheckRules).not.toHaveBeenCalled();
    });
  });

  describe('feature mapping', () => {
    it('should map whiteboard to whiteboardFirstVisit rule', async () => {
      renderHook(() => useFirstVisitTour('whiteboard'));

      await vi.advanceTimersByTimeAsync(1000);

      expect(mockGetCacheEntry).toHaveBeenCalledWith('test-user-123', 'whiteboardFirstVisit');
    });

    it('should map book-creator to bookCreatorFirstVisit rule', async () => {
      renderHook(() => useFirstVisitTour('book-creator'));

      await vi.advanceTimersByTimeAsync(1000);

      expect(mockGetCacheEntry).toHaveBeenCalledWith('test-user-123', 'bookCreatorFirstVisit');
    });
  });

  describe('options', () => {
    it('should respect custom delay', async () => {
      renderHook(() => useFirstVisitTour('whiteboard', { delay: 2000 }));

      // Should not have checked yet
      await vi.advanceTimersByTimeAsync(1500);
      expect(mockGetCacheEntry).not.toHaveBeenCalled();

      // Now it should check
      await vi.advanceTimersByTimeAsync(500);
      expect(mockGetCacheEntry).toHaveBeenCalled();
    });

    it('should not run when enabled is false', async () => {
      renderHook(() => useFirstVisitTour('whiteboard', { enabled: false }));

      await vi.advanceTimersByTimeAsync(2000);

      expect(mockGetCacheEntry).not.toHaveBeenCalled();
      expect(mockCheckRules).not.toHaveBeenCalled();
    });
  });

  describe('edge cases', () => {
    it('should not run when user is null', async () => {
      mockUseAuth.mockReturnValue({ user: null });

      renderHook(() => useFirstVisitTour('whiteboard'));

      await vi.advanceTimersByTimeAsync(1000);

      expect(mockGetCacheEntry).not.toHaveBeenCalled();
    });

    it('should not run when judy context is null', async () => {
      mockUseJudyOptional.mockReturnValue(null);

      renderHook(() => useFirstVisitTour('whiteboard'));

      await vi.advanceTimersByTimeAsync(1000);

      expect(mockGetCacheEntry).not.toHaveBeenCalled();
    });

    it('should only check once even with re-renders', async () => {
      const { rerender } = renderHook(() => useFirstVisitTour('whiteboard'));

      await vi.advanceTimersByTimeAsync(1000);
      expect(mockGetCacheEntry).toHaveBeenCalledTimes(1);

      // Re-render multiple times
      rerender();
      rerender();
      rerender();

      await vi.advanceTimersByTimeAsync(1000);

      // Should still only have been called once
      expect(mockGetCacheEntry).toHaveBeenCalledTimes(1);
    });

    it('should handle getCacheEntry errors gracefully', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGetCacheEntry.mockRejectedValue(new Error('Network error'));

      renderHook(() => useFirstVisitTour('whiteboard'));

      await vi.advanceTimersByTimeAsync(1000);

      expect(consoleSpy).toHaveBeenCalledWith(
        '[useFirstVisitTour] Error checking first visit'
      );
      expect(mockCheckRules).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });
  });
});
