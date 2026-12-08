// @vitest-environment jsdom
/**
 * Tests for useAutoFoldSidepanel hook
 *
 * This hook manages auto-folding of sidepanel panels when items are selected
 * in the left column of wizard-based screens.
 */

import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useAutoFoldSidepanel } from '@/lib/hooks/useAutoFoldSidepanel';

describe('useAutoFoldSidepanel', () => {
  // Test step type for BookCreator-like wizard
  type TestStep = 'genre' | 'setting' | 'character' | 'section';

  describe('initialization', () => {
    it('should initialize with null expandedStep by default', () => {
      const { result } = renderHook(() => useAutoFoldSidepanel<TestStep>());

      expect(result.current.state.expandedStep).toBeNull();
      expect(result.current.state.expandAllItemsInStep).toBe(false);
    });

    it('should initialize with provided initialExpandedStep', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          initialExpandedStep: 'genre',
        })
      );

      expect(result.current.state.expandedStep).toBe('genre');
    });
  });

  describe('expandStep', () => {
    it('should expand the specified step', () => {
      const { result } = renderHook(() => useAutoFoldSidepanel<TestStep>());

      act(() => {
        result.current.expandStep('setting');
      });

      expect(result.current.state.expandedStep).toBe('setting');
    });

    it('should collapse previous step when expanding new step', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          initialExpandedStep: 'genre',
        })
      );

      expect(result.current.state.expandedStep).toBe('genre');

      act(() => {
        result.current.expandStep('setting');
      });

      expect(result.current.state.expandedStep).toBe('setting');
      expect(result.current.isStepExpanded('genre')).toBe(false);
    });

    it('should call onStepExpand callback when expanding', () => {
      const onStepExpand = vi.fn();
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          onStepExpand,
        })
      );

      act(() => {
        result.current.expandStep('character');
      });

      expect(onStepExpand).toHaveBeenCalledWith('character');
      expect(onStepExpand).toHaveBeenCalledTimes(1);
    });
  });

  describe('collapseAll', () => {
    it('should collapse all panels', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          initialExpandedStep: 'genre',
        })
      );

      expect(result.current.state.expandedStep).toBe('genre');

      act(() => {
        result.current.collapseAll();
      });

      expect(result.current.state.expandedStep).toBeNull();
    });
  });

  describe('toggleStep', () => {
    it('should expand collapsed step', () => {
      const { result } = renderHook(() => useAutoFoldSidepanel<TestStep>());

      act(() => {
        result.current.toggleStep('genre');
      });

      expect(result.current.state.expandedStep).toBe('genre');
    });

    it('should collapse expanded step', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          initialExpandedStep: 'genre',
        })
      );

      act(() => {
        result.current.toggleStep('genre');
      });

      expect(result.current.state.expandedStep).toBeNull();
    });

    it('should switch to different step when toggling another step', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          initialExpandedStep: 'genre',
        })
      );

      act(() => {
        result.current.toggleStep('setting');
      });

      expect(result.current.state.expandedStep).toBe('setting');
      expect(result.current.isStepExpanded('genre')).toBe(false);
    });
  });

  describe('isStepExpanded', () => {
    it('should return true for expanded step', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          initialExpandedStep: 'genre',
        })
      );

      expect(result.current.isStepExpanded('genre')).toBe(true);
      expect(result.current.isStepExpanded('setting')).toBe(false);
    });

    it('should return false when no step is expanded', () => {
      const { result } = renderHook(() => useAutoFoldSidepanel<TestStep>());

      expect(result.current.isStepExpanded('genre')).toBe(false);
      expect(result.current.isStepExpanded('setting')).toBe(false);
    });
  });

  describe('multi-select steps', () => {
    it('should identify multi-select steps correctly', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          multiSelectSteps: ['character', 'section'],
        })
      );

      expect(result.current.isMultiSelectStep('character')).toBe(true);
      expect(result.current.isMultiSelectStep('section')).toBe(true);
      expect(result.current.isMultiSelectStep('genre')).toBe(false);
      expect(result.current.isMultiSelectStep('setting')).toBe(false);
    });

    it('should set expandAllItemsInStep true for expanded multi-select step', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          multiSelectSteps: ['character', 'section'],
        })
      );

      // Initially false
      expect(result.current.state.expandAllItemsInStep).toBe(false);

      // Expand a multi-select step
      act(() => {
        result.current.expandStep('character');
      });

      expect(result.current.state.expandAllItemsInStep).toBe(true);
    });

    it('should set expandAllItemsInStep false for expanded single-select step', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          multiSelectSteps: ['character', 'section'],
        })
      );

      act(() => {
        result.current.expandStep('genre');
      });

      expect(result.current.state.expandAllItemsInStep).toBe(false);
    });

    it('shouldExpandAllItems should return true only for expanded multi-select step', () => {
      const { result } = renderHook(() =>
        useAutoFoldSidepanel<TestStep>({
          multiSelectSteps: ['character', 'section'],
        })
      );

      // Expand character (multi-select)
      act(() => {
        result.current.expandStep('character');
      });

      expect(result.current.shouldExpandAllItems('character')).toBe(true);
      expect(result.current.shouldExpandAllItems('section')).toBe(false);
      expect(result.current.shouldExpandAllItems('genre')).toBe(false);
    });
  });

  describe('SectionCreator panel type', () => {
    // Test with SectionCreator-like panel types
    type PanelId = 'beat' | 'draft' | 'critique' | 'summary';

    it('should work with SectionCreator panel types', () => {
      const { result } = renderHook(() => useAutoFoldSidepanel<PanelId>());

      act(() => {
        result.current.expandStep('beat');
      });

      expect(result.current.state.expandedStep).toBe('beat');
      expect(result.current.isStepExpanded('beat')).toBe(true);
      expect(result.current.isStepExpanded('draft')).toBe(false);

      act(() => {
        result.current.expandStep('draft');
      });

      expect(result.current.state.expandedStep).toBe('draft');
      expect(result.current.isStepExpanded('beat')).toBe(false);
      expect(result.current.isStepExpanded('draft')).toBe(true);
    });
  });
});
