/**
 * useAutoFoldSidepanel - Hook for auto-folding sidepanel panels on selection
 *
 * This hook manages the expand/collapse state of sidepanel panels.
 * When a user selects an item in the left column (step), the corresponding
 * panel in the sidepanel automatically expands and all others collapse.
 *
 * Features:
 * - Single-select steps: Expands the step panel, collapses others
 * - Multi-select steps: Expands the step panel AND all items within it
 * - Integrates with existing useTwoColumnCollapse for layout coordination
 */

'use client';

import { useState, useCallback, useMemo } from 'react';

/* ========== Types ========== */

export interface AutoFoldState<TStep extends string> {
  /** Currently expanded step (null = all collapsed) */
  expandedStep: TStep | null;

  /** For multi-select steps: all items are expanded when step is expanded */
  expandAllItemsInStep: boolean;
}

export interface UseAutoFoldSidepanelConfig<TStep extends string> {
  /** List of steps that support multi-select (e.g., 'character', 'section') */
  multiSelectSteps?: TStep[];

  /** Initial expanded step (optional) */
  initialExpandedStep?: TStep | null;

  /** Callback when step expands (for analytics, logging, etc.) */
  onStepExpand?: (step: TStep) => void;
}

export interface UseAutoFoldSidepanelReturn<TStep extends string> {
  /** Current auto-fold state */
  state: AutoFoldState<TStep>;

  /**
   * Expand a specific step and collapse all others.
   * For multi-select steps, this also marks all items as expanded.
   * Call this from selection handlers (e.g., when user clicks an EntityCard).
   */
  expandStep: (step: TStep) => void;

  /**
   * Collapse all panels (reset to initial state).
   */
  collapseAll: () => void;

  /**
   * Toggle a specific step (expand if collapsed, collapse if expanded).
   * Use this for manual panel header clicks.
   */
  toggleStep: (step: TStep) => void;

  /**
   * Check if a step is currently expanded.
   */
  isStepExpanded: (step: TStep) => boolean;

  /**
   * Check if a step is a multi-select step.
   */
  isMultiSelectStep: (step: TStep) => boolean;

  /**
   * For multi-select steps: Check if all items should be expanded.
   * Returns true only if the step is expanded AND is a multi-select step.
   */
  shouldExpandAllItems: (step: TStep) => boolean;
}

/* ========== Hook Implementation ========== */

export function useAutoFoldSidepanel<TStep extends string>(
  config: UseAutoFoldSidepanelConfig<TStep> = {}
): UseAutoFoldSidepanelReturn<TStep> {
  const {
    multiSelectSteps = [],
    initialExpandedStep = null,
    onStepExpand,
  } = config;

  // Core state: which step is expanded
  const [expandedStep, setExpandedStep] = useState<TStep | null>(initialExpandedStep);

  // Memoize multi-select step lookup
  const multiSelectStepSet = useMemo(
    () => new Set(multiSelectSteps),
    [multiSelectSteps]
  );

  // Check if a step is multi-select
  const isMultiSelectStep = useCallback(
    (step: TStep): boolean => multiSelectStepSet.has(step),
    [multiSelectStepSet]
  );

  // Expand a specific step (and collapse all others)
  const expandStep = useCallback(
    (step: TStep) => {
      setExpandedStep(step);
      onStepExpand?.(step);
    },
    [onStepExpand]
  );

  // Collapse all panels
  const collapseAll = useCallback(() => {
    setExpandedStep(null);
  }, []);

  // Toggle a specific step
  const toggleStep = useCallback(
    (step: TStep) => {
      setExpandedStep((prev) => {
        if (prev === step) {
          return null; // Collapse if already expanded
        }
        onStepExpand?.(step);
        return step; // Expand this step
      });
    },
    [onStepExpand]
  );

  // Check if a step is expanded
  const isStepExpanded = useCallback(
    (step: TStep): boolean => expandedStep === step,
    [expandedStep]
  );

  // Check if all items in a step should be expanded
  // (only for multi-select steps that are currently expanded)
  const shouldExpandAllItems = useCallback(
    (step: TStep): boolean => {
      return expandedStep === step && multiSelectStepSet.has(step);
    },
    [expandedStep, multiSelectStepSet]
  );

  // Compute derived state
  const state: AutoFoldState<TStep> = useMemo(
    () => ({
      expandedStep,
      expandAllItemsInStep: expandedStep !== null && multiSelectStepSet.has(expandedStep),
    }),
    [expandedStep, multiSelectStepSet]
  );

  return {
    state,
    expandStep,
    collapseAll,
    toggleStep,
    isStepExpanded,
    isMultiSelectStep,
    shouldExpandAllItems,
  };
}

export default useAutoFoldSidepanel;
