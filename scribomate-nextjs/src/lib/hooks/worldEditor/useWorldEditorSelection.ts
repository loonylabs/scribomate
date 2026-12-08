/**
 * useWorldEditorSelection - Hook for managing World Editor selection state
 *
 * Manages:
 * - Selection state: default (World Details + WorldLore) or character details
 * - Panel expand/collapse state for navigation panels
 *
 * @since World Editor Restructure
 */

'use client';

import { useState, useCallback, useMemo } from 'react';

/* ========== Types ========== */

/**
 * Selection types for the World Editor left column content.
 */
export type WorldEditorSelection =
  | { type: 'default' }                           // World Details + WorldLore
  | { type: 'character'; characterId: string };   // Character Details

/**
 * Navigation panel identifiers for the sidepanel.
 */
export type WorldEditorPanel = 'series' | 'characters' | 'worldLore';

/**
 * Configuration for the hook.
 */
export interface UseWorldEditorSelectionConfig {
  /** Initial selection state (defaults to 'default') */
  initialSelection?: WorldEditorSelection;
  /** Initial expanded panel (defaults to null = all collapsed) */
  initialExpandedPanel?: WorldEditorPanel | null;
  /** Callback when selection changes */
  onSelectionChange?: (selection: WorldEditorSelection) => void;
}

/**
 * Return type for the hook.
 */
export interface UseWorldEditorSelectionReturn {
  /** Current selection state */
  selection: WorldEditorSelection;

  /** Currently expanded navigation panel (null = all collapsed) */
  expandedPanel: WorldEditorPanel | null;

  /**
   * Select the default view (World Details + WorldLore).
   * Also expands the worldLore panel if not already expanded.
   */
  selectDefault: () => void;

  /**
   * Select a character for viewing/editing.
   * Automatically expands the characters panel.
   */
  selectCharacter: (characterId: string) => void;

  /**
   * Toggle a navigation panel (expand if collapsed, collapse if expanded).
   * When expanding a panel, all others collapse.
   */
  togglePanel: (panel: WorldEditorPanel) => void;

  /**
   * Check if a panel is currently expanded.
   */
  isPanelExpanded: (panel: WorldEditorPanel) => boolean;

  /**
   * Collapse all navigation panels.
   */
  collapseAllPanels: () => void;

  /**
   * Check if viewing default (World Details + WorldLore).
   */
  isDefaultView: boolean;

  /**
   * Get the currently selected character ID (null if not viewing a character).
   */
  selectedCharacterId: string | null;
}

/* ========== Hook Implementation ========== */

export function useWorldEditorSelection(
  config: UseWorldEditorSelectionConfig = {}
): UseWorldEditorSelectionReturn {
  const {
    initialSelection = { type: 'default' },
    initialExpandedPanel = null,
    onSelectionChange,
  } = config;

  // Selection state
  const [selection, setSelection] = useState<WorldEditorSelection>(initialSelection);

  // Panel expand/collapse state
  const [expandedPanel, setExpandedPanel] = useState<WorldEditorPanel | null>(initialExpandedPanel);

  // Select default view
  const selectDefault = useCallback(() => {
    const newSelection: WorldEditorSelection = { type: 'default' };
    setSelection(newSelection);
    onSelectionChange?.(newSelection);
  }, [onSelectionChange]);

  // Select a character
  const selectCharacter = useCallback((characterId: string) => {
    const newSelection: WorldEditorSelection = { type: 'character', characterId };
    setSelection(newSelection);
    // Auto-expand characters panel when selecting a character
    setExpandedPanel('characters');
    onSelectionChange?.(newSelection);
  }, [onSelectionChange]);

  // Toggle panel
  const togglePanel = useCallback((panel: WorldEditorPanel) => {
    setExpandedPanel((prev) => (prev === panel ? null : panel));
  }, []);

  // Check if panel is expanded
  const isPanelExpanded = useCallback(
    (panel: WorldEditorPanel): boolean => expandedPanel === panel,
    [expandedPanel]
  );

  // Collapse all panels
  const collapseAllPanels = useCallback(() => {
    setExpandedPanel(null);
  }, []);

  // Computed values
  const isDefaultView = useMemo(() => selection.type === 'default', [selection]);

  const selectedCharacterId = useMemo(() => {
    return selection.type === 'character' ? selection.characterId : null;
  }, [selection]);

  return {
    selection,
    expandedPanel,
    selectDefault,
    selectCharacter,
    togglePanel,
    isPanelExpanded,
    collapseAllPanels,
    isDefaultView,
    selectedCharacterId,
  };
}

export default useWorldEditorSelection;
