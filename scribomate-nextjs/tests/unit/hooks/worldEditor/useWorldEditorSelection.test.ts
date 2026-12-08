// @vitest-environment jsdom
/**
 * useWorldEditorSelection Hook Tests
 *
 * Tests for the World Editor selection state management hook.
 *
 * @since World Editor Restructure
 */

import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useWorldEditorSelection } from '@/lib/hooks/worldEditor/useWorldEditorSelection';

describe('useWorldEditorSelection', () => {
  describe('initial state', () => {
    it('should have default selection type', () => {
      const { result } = renderHook(() => useWorldEditorSelection());

      expect(result.current.selection.type).toBe('default');
      expect(result.current.isDefaultView).toBe(true);
      expect(result.current.selectedCharacterId).toBeNull();
    });

    it('should have no expanded panel by default', () => {
      const { result } = renderHook(() => useWorldEditorSelection());

      expect(result.current.expandedPanel).toBeNull();
    });

    it('should accept initial selection config', () => {
      const { result } = renderHook(() =>
        useWorldEditorSelection({
          initialSelection: { type: 'character', characterId: 'char-1' },
          initialExpandedPanel: 'characters',
        })
      );

      expect(result.current.selection.type).toBe('character');
      expect(result.current.selectedCharacterId).toBe('char-1');
      expect(result.current.expandedPanel).toBe('characters');
    });
  });

  describe('selectDefault', () => {
    it('should switch to default view', () => {
      const { result } = renderHook(() =>
        useWorldEditorSelection({
          initialSelection: { type: 'character', characterId: 'char-1' },
        })
      );

      act(() => {
        result.current.selectDefault();
      });

      expect(result.current.selection.type).toBe('default');
      expect(result.current.isDefaultView).toBe(true);
      expect(result.current.selectedCharacterId).toBeNull();
    });

    it('should call onSelectionChange callback', () => {
      const onSelectionChange = vi.fn();
      const { result } = renderHook(() =>
        useWorldEditorSelection({
          initialSelection: { type: 'character', characterId: 'char-1' },
          onSelectionChange,
        })
      );

      act(() => {
        result.current.selectDefault();
      });

      expect(onSelectionChange).toHaveBeenCalledWith({ type: 'default' });
    });
  });

  describe('selectCharacter', () => {
    it('should switch to character view', () => {
      const { result } = renderHook(() => useWorldEditorSelection());

      act(() => {
        result.current.selectCharacter('char-1');
      });

      expect(result.current.selection.type).toBe('character');
      expect(result.current.selectedCharacterId).toBe('char-1');
      expect(result.current.isDefaultView).toBe(false);
    });

    it('should auto-expand characters panel', () => {
      const { result } = renderHook(() => useWorldEditorSelection());

      act(() => {
        result.current.selectCharacter('char-1');
      });

      expect(result.current.expandedPanel).toBe('characters');
    });

    it('should call onSelectionChange callback', () => {
      const onSelectionChange = vi.fn();
      const { result } = renderHook(() =>
        useWorldEditorSelection({ onSelectionChange })
      );

      act(() => {
        result.current.selectCharacter('char-1');
      });

      expect(onSelectionChange).toHaveBeenCalledWith({
        type: 'character',
        characterId: 'char-1',
      });
    });
  });

  describe('togglePanel', () => {
    it('should expand a collapsed panel', () => {
      const { result } = renderHook(() => useWorldEditorSelection());

      act(() => {
        result.current.togglePanel('series');
      });

      expect(result.current.expandedPanel).toBe('series');
      expect(result.current.isPanelExpanded('series')).toBe(true);
    });

    it('should collapse an expanded panel', () => {
      const { result } = renderHook(() =>
        useWorldEditorSelection({ initialExpandedPanel: 'series' })
      );

      act(() => {
        result.current.togglePanel('series');
      });

      expect(result.current.expandedPanel).toBeNull();
      expect(result.current.isPanelExpanded('series')).toBe(false);
    });

    it('should switch to different panel', () => {
      const { result } = renderHook(() =>
        useWorldEditorSelection({ initialExpandedPanel: 'series' })
      );

      act(() => {
        result.current.togglePanel('characters');
      });

      expect(result.current.expandedPanel).toBe('characters');
      expect(result.current.isPanelExpanded('series')).toBe(false);
      expect(result.current.isPanelExpanded('characters')).toBe(true);
    });
  });

  describe('collapseAllPanels', () => {
    it('should collapse all panels', () => {
      const { result } = renderHook(() =>
        useWorldEditorSelection({ initialExpandedPanel: 'worldLore' })
      );

      act(() => {
        result.current.collapseAllPanels();
      });

      expect(result.current.expandedPanel).toBeNull();
      expect(result.current.isPanelExpanded('series')).toBe(false);
      expect(result.current.isPanelExpanded('characters')).toBe(false);
      expect(result.current.isPanelExpanded('worldLore')).toBe(false);
    });
  });

  describe('isPanelExpanded', () => {
    it('should return true for expanded panel', () => {
      const { result } = renderHook(() =>
        useWorldEditorSelection({ initialExpandedPanel: 'series' })
      );

      expect(result.current.isPanelExpanded('series')).toBe(true);
      expect(result.current.isPanelExpanded('characters')).toBe(false);
      expect(result.current.isPanelExpanded('worldLore')).toBe(false);
    });
  });
});
