// @vitest-environment jsdom
/**
 * useEntityPanel Hook Tests
 *
 * Tests the entity panel hook's collapse functionality including:
 * - Uncontrolled mode (default): internal state management
 * - Controlled mode (auto-fold): external state management
 *
 * @since Auto-Fold Feature
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useEntityPanel } from '@/lib/hooks/useEntityPanel';

describe('useEntityPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('returns expected properties', () => {
      const { result } = renderHook(() =>
        useEntityPanel({ item: null })
      );

      expect(result.current).toHaveProperty('editMode');
      expect(result.current).toHaveProperty('editingItem');
      expect(result.current).toHaveProperty('isCollapsed');
      expect(result.current).toHaveProperty('startEditing');
      expect(result.current).toHaveProperty('saveEditedItem');
      expect(result.current).toHaveProperty('cancelEditing');
      expect(result.current).toHaveProperty('toggleCollapse');
      expect(result.current).toHaveProperty('setFieldValue');
    });

    it('starts collapsed in uncontrolled mode (default)', () => {
      const { result } = renderHook(() =>
        useEntityPanel({ item: { name: 'Test' } })
      );

      expect(result.current.isCollapsed).toBe(true);
    });

    it('starts in non-edit mode', () => {
      const { result } = renderHook(() =>
        useEntityPanel({ item: { name: 'Test' } })
      );

      expect(result.current.editMode).toBe(false);
      expect(result.current.editingItem).toBeNull();
    });
  });

  describe('uncontrolled collapse mode', () => {
    it('toggleCollapse toggles internal state', () => {
      const { result } = renderHook(() =>
        useEntityPanel({ item: { name: 'Test' } })
      );

      expect(result.current.isCollapsed).toBe(true);

      act(() => {
        result.current.toggleCollapse();
      });

      expect(result.current.isCollapsed).toBe(false);

      act(() => {
        result.current.toggleCollapse();
      });

      expect(result.current.isCollapsed).toBe(true);
    });
  });

  describe('controlled collapse mode (auto-fold)', () => {
    it('uses external isCollapsed state when provided', () => {
      const onToggle = vi.fn();

      const { result } = renderHook(() =>
        useEntityPanel({
          item: { name: 'Test' },
          isCollapsedExternal: false,
          onToggleCollapseExternal: onToggle,
        })
      );

      expect(result.current.isCollapsed).toBe(false);
    });

    it('calls external toggle when in controlled mode', () => {
      const onToggle = vi.fn();

      const { result } = renderHook(() =>
        useEntityPanel({
          item: { name: 'Test' },
          isCollapsedExternal: true,
          onToggleCollapseExternal: onToggle,
        })
      );

      act(() => {
        result.current.toggleCollapse();
      });

      expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('does not modify internal state in controlled mode', () => {
      const onToggle = vi.fn();

      const { result, rerender } = renderHook(
        ({ isCollapsed }) =>
          useEntityPanel({
            item: { name: 'Test' },
            isCollapsedExternal: isCollapsed,
            onToggleCollapseExternal: onToggle,
          }),
        { initialProps: { isCollapsed: true } }
      );

      expect(result.current.isCollapsed).toBe(true);

      // Simulating parent toggling the state
      rerender({ isCollapsed: false });

      expect(result.current.isCollapsed).toBe(false);
    });

    it('reflects external state changes immediately', () => {
      const onToggle = vi.fn();

      const { result, rerender } = renderHook(
        ({ isCollapsed }) =>
          useEntityPanel({
            item: { name: 'Test' },
            isCollapsedExternal: isCollapsed,
            onToggleCollapseExternal: onToggle,
          }),
        { initialProps: { isCollapsed: true } }
      );

      expect(result.current.isCollapsed).toBe(true);

      rerender({ isCollapsed: false });
      expect(result.current.isCollapsed).toBe(false);

      rerender({ isCollapsed: true });
      expect(result.current.isCollapsed).toBe(true);
    });
  });

  describe('edit mode', () => {
    it('startEditing enters edit mode and clones item', () => {
      const item = { name: 'Test', description: 'Description' };

      const { result } = renderHook(() =>
        useEntityPanel({ item })
      );

      act(() => {
        result.current.startEditing();
      });

      expect(result.current.editMode).toBe(true);
      expect(result.current.editingItem).not.toBe(item);
      expect(result.current.editingItem.name).toBe('Test');
    });

    it('startEditing auto-expands panel in uncontrolled mode', () => {
      const item = { name: 'Test' };

      const { result } = renderHook(() =>
        useEntityPanel({ item })
      );

      // Initially collapsed
      expect(result.current.isCollapsed).toBe(true);

      act(() => {
        result.current.startEditing();
      });

      // Should be expanded after starting edit
      expect(result.current.isCollapsed).toBe(false);
    });

    it('startEditing calls external toggle in controlled mode when collapsed', () => {
      const onToggle = vi.fn();
      const item = { name: 'Test' };

      const { result } = renderHook(() =>
        useEntityPanel({
          item,
          isCollapsedExternal: true,
          onToggleCollapseExternal: onToggle,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('startEditing does not call external toggle when already expanded', () => {
      const onToggle = vi.fn();
      const item = { name: 'Test' };

      const { result } = renderHook(() =>
        useEntityPanel({
          item,
          isCollapsedExternal: false,
          onToggleCollapseExternal: onToggle,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      expect(onToggle).not.toHaveBeenCalled();
    });

    it('cancelEditing exits edit mode', () => {
      const item = { name: 'Test' };

      const { result } = renderHook(() =>
        useEntityPanel({ item })
      );

      act(() => {
        result.current.startEditing();
      });

      expect(result.current.editMode).toBe(true);

      act(() => {
        result.current.cancelEditing();
      });

      expect(result.current.editMode).toBe(false);
    });

    it('saveEditedItem calls onUpdateItem and exits edit mode', () => {
      const onUpdateItem = vi.fn();
      const item = { name: 'Test' };

      const { result } = renderHook(() =>
        useEntityPanel({ item, onUpdateItem })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.setFieldValue('name', 'Updated');
      });

      act(() => {
        result.current.saveEditedItem();
      });

      expect(onUpdateItem).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Updated' })
      );
      expect(result.current.editMode).toBe(false);
    });
  });

  describe('setFieldValue', () => {
    it('updates simple field value', () => {
      const item = { name: 'Test', description: 'Original' };

      const { result } = renderHook(() =>
        useEntityPanel({ item })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.setFieldValue('description', 'Updated');
      });

      expect(result.current.editingItem.description).toBe('Updated');
    });

    it('updates nested field value using dot notation', () => {
      const item = { name: 'Test', metadata: { author: 'Original' } };

      const { result } = renderHook(() =>
        useEntityPanel({ item })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.setFieldValue('metadata.author', 'Updated');
      });

      expect(result.current.editingItem.metadata.author).toBe('Updated');
    });
  });

  describe('does not start editing without item', () => {
    it('startEditing does nothing when item is null', () => {
      const { result } = renderHook(() =>
        useEntityPanel({ item: null })
      );

      act(() => {
        result.current.startEditing();
      });

      expect(result.current.editMode).toBe(false);
      expect(result.current.editingItem).toBeNull();
    });
  });
});
