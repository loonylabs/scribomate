// @vitest-environment jsdom
/**
 * useBookCreatorWizard Hook Tests
 *
 * Tests the wizard UI state hook for navigation, loading, and error management.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Mock dependencies
vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: vi.fn(),
}));

vi.mock('@/lib/judy/judyEventBus', () => ({
  judyEventBus: {
    on: vi.fn(() => vi.fn()), // Returns unsubscribe function
    emitTourAction: vi.fn(),
  },
}));

import { useBookCreatorWizard } from '@/lib/hooks/bookCreator/useBookCreatorWizard';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { judyEventBus } from '@/lib/judy/judyEventBus';
import { STEP_ORDER } from '@/lib/hooks/bookCreator/types';

describe('useBookCreatorWizard', () => {
  const mockUpdateData = vi.fn();
  const mockStorageData = {
    ui: {
      bookCreator: {
        currentStep: 'bookType' as const,
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useScribomateBookStorage).mockReturnValue({
      data: mockStorageData,
      updateData: mockUpdateData,
      isLoading: false,
      getActiveBookId: vi.fn(() => 'mock-book-id'),
    } as never);
  });

  describe('initialization', () => {
    it('returns all expected properties', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      // Navigation state
      expect(result.current).toHaveProperty('currentStep');
      expect(result.current).toHaveProperty('currentStepIndex');
      expect(result.current).toHaveProperty('isFirstStep');
      expect(result.current).toHaveProperty('isLastStep');

      // Navigation actions
      expect(result.current).toHaveProperty('setCurrentStep');
      expect(result.current).toHaveProperty('goToNextStep');
      expect(result.current).toHaveProperty('goToPreviousStep');

      // Loading/Error state
      expect(result.current).toHaveProperty('isLoading');
      expect(result.current).toHaveProperty('setIsLoading');
      expect(result.current).toHaveProperty('isAnyLoading');
      expect(result.current).toHaveProperty('error');
      expect(result.current).toHaveProperty('setError');
    });

    it('starts at bookType step', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      expect(result.current.currentStep).toBe('bookType');
      expect(result.current.currentStepIndex).toBe(0);
      expect(result.current.isFirstStep).toBe(true);
      expect(result.current.isLastStep).toBe(false);
    });

    it('starts with no loading state', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      expect(result.current.isAnyLoading).toBe(false);
      expect(result.current.isLoading.bookType).toBe(false);
      expect(result.current.isLoading.genre).toBe(false);
    });

    it('starts with no error', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      expect(result.current.error).toBeNull();
    });
  });

  describe('navigation', () => {
    it('setCurrentStep updates step and persists to storage', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      act(() => {
        result.current.setCurrentStep('genre');
      });

      expect(result.current.currentStep).toBe('genre');
      expect(mockUpdateData).toHaveBeenCalled();
    });

    it('goToNextStep advances to next step', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('genre');
      expect(result.current.currentStepIndex).toBe(1);
    });

    it('goToNextStep does nothing at last step', () => {
      // Start at review (last step)
      vi.mocked(useScribomateBookStorage).mockReturnValue({
        data: {
          ui: { bookCreator: { currentStep: 'review' } },
        },
        updateData: mockUpdateData,
        isLoading: false,
        getActiveBookId: vi.fn(() => 'mock-book-id'),
      } as never);

      const { result } = renderHook(() => useBookCreatorWizard());

      // Manually set to last step
      act(() => {
        result.current.setCurrentStep('review');
      });

      mockUpdateData.mockClear();

      act(() => {
        result.current.goToNextStep();
      });

      // Should not advance past review
      expect(result.current.currentStep).toBe('review');
    });

    it('goToPreviousStep goes back one step', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      // First go to genre
      act(() => {
        result.current.setCurrentStep('genre');
      });

      mockUpdateData.mockClear();

      // Then go back
      act(() => {
        result.current.goToPreviousStep();
      });

      expect(result.current.currentStep).toBe('bookType');
    });

    it('goToPreviousStep does nothing at first step', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      act(() => {
        result.current.goToPreviousStep();
      });

      expect(result.current.currentStep).toBe('bookType');
      expect(result.current.isFirstStep).toBe(true);
    });

    it('correctly computes isFirstStep and isLastStep', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      // First step
      expect(result.current.isFirstStep).toBe(true);
      expect(result.current.isLastStep).toBe(false);

      // Middle step
      act(() => {
        result.current.setCurrentStep('audience');
      });
      expect(result.current.isFirstStep).toBe(false);
      expect(result.current.isLastStep).toBe(false);

      // Last step
      act(() => {
        result.current.setCurrentStep('review');
      });
      expect(result.current.isFirstStep).toBe(false);
      expect(result.current.isLastStep).toBe(true);
    });
  });

  describe('loading state', () => {
    it('setIsLoading updates loading for specific step', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      act(() => {
        result.current.setIsLoading(prev => ({ ...prev, genre: true }));
      });

      expect(result.current.isLoading.genre).toBe(true);
      expect(result.current.isLoading.bookType).toBe(false);
      expect(result.current.isAnyLoading).toBe(true);
    });

    it('isAnyLoading is true when any step is loading', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      expect(result.current.isAnyLoading).toBe(false);

      act(() => {
        result.current.setIsLoading(prev => ({ ...prev, character: true }));
      });

      expect(result.current.isAnyLoading).toBe(true);
    });

    it('isAnyLoading is false when no step is loading', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      act(() => {
        result.current.setIsLoading(prev => ({ ...prev, genre: true }));
      });
      expect(result.current.isAnyLoading).toBe(true);

      act(() => {
        result.current.setIsLoading(prev => ({ ...prev, genre: false }));
      });
      expect(result.current.isAnyLoading).toBe(false);
    });
  });

  describe('error state', () => {
    it('setError updates error state', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      const error = new Error('Test error');

      act(() => {
        result.current.setError(error);
      });

      expect(result.current.error).toBe(error);
    });

    it('setError can clear error', () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      act(() => {
        result.current.setError(new Error('Test'));
      });
      expect(result.current.error).not.toBeNull();

      act(() => {
        result.current.setError(null);
      });
      expect(result.current.error).toBeNull();
    });
  });

  describe('tour integration', () => {
    it('emits tour event when step changes', async () => {
      const { result } = renderHook(() => useBookCreatorWizard());

      act(() => {
        result.current.setCurrentStep('genre');
      });

      // Wait for setTimeout
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(judyEventBus.emitTourAction).toHaveBeenCalledWith(
        'tour:bookcreator:step:genre',
        { step: 'genre' }
      );
    });

    it('subscribes to tour sync requests', () => {
      renderHook(() => useBookCreatorWizard());

      expect(judyEventBus.on).toHaveBeenCalledWith(
        'tour:syncRequest',
        expect.any(Function)
      );
    });
  });
});
