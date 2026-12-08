// src/lib/hooks/useEntityPanel.ts
'use client';

import { useState, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '@/lib/logging';

interface UseEntityPanelProps {
  item: any | null;
  onUpdateItem?: (updatedItem: any) => void;
  entityType?: string;
  // Controlled collapse mode (for auto-fold functionality)
  isCollapsedExternal?: boolean;
  onToggleCollapseExternal?: () => void;
}

interface UseEntityPanelResult {
  editMode: boolean;
  editingItem: any | null;
  isCollapsed: boolean;
  startEditing: () => void;
  saveEditedItem: () => void;
  cancelEditing: () => void;
  toggleCollapse: () => void;
  setFieldValue: (fieldKey: string, value: any) => void;
  setEditingItem: (item: any) => void;
}

/**
 * Hook for controlling entity panel state (collapse, edit mode, field updates)
 *
 * Handles internal _id management for proper update tracking in multi-select scenarios.
 */
export function useEntityPanel({
  item,
  onUpdateItem,
  entityType,
  isCollapsedExternal,
  onToggleCollapseExternal,
}: UseEntityPanelProps): UseEntityPanelResult {
  const [editMode, setEditMode] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [isCollapsedInternal, setIsCollapsedInternal] = useState(true); // Default collapsed for auto-fold

  // Support controlled mode: use external state if provided, otherwise internal
  const isControlledMode = isCollapsedExternal !== undefined && onToggleCollapseExternal !== undefined;
  const isCollapsed = isControlledMode ? isCollapsedExternal : isCollapsedInternal;

  /**
   * Copy _id as non-enumerable property to new object
   */
  const copyInternalId = useCallback((source: any, target: any) => {
    if (source && source._id !== undefined && target._id === undefined) {
      Object.defineProperty(target, '_id', {
        value: source._id,
        enumerable: false,
        writable: false,
        configurable: false,
      });
    }
  }, []);

  /**
   * Toggle panel collapse state
   * Supports both controlled and uncontrolled modes
   */
  const toggleCollapse = useCallback(() => {
    if (isControlledMode) {
      onToggleCollapseExternal!();
    } else {
      setIsCollapsedInternal((prev) => !prev);
    }
  }, [isControlledMode, onToggleCollapseExternal]);

  /**
   * Start editing mode
   * Auto-expands the panel when entering edit mode
   */
  const startEditing = useCallback(() => {
    if (!item) return;

    const clone = { ...item };

    // Generate ID if missing
    if (!item._id) {
      const newId = uuidv4();

      // Attach ID to original item and clone
      Object.defineProperty(item, '_id', {
        value: newId,
        enumerable: false,
        writable: false,
        configurable: false,
      });

      Object.defineProperty(clone, '_id', {
        value: newId,
        enumerable: false,
        writable: false,
        configurable: false,
      });

      if (process.env.NODE_ENV !== 'production') {
        logger.debug('Generated new _id for entity', { context: 'useEntityPanel', metadata: { entityType: entityType || 'entity', newId } });
      }
    } else {
      copyInternalId(item, clone);
    }

    setEditingItem(clone);
    setEditMode(true);
    // Auto-expand when entering edit mode
    if (isControlledMode) {
      // In controlled mode, only expand if currently collapsed
      if (isCollapsedExternal) {
        onToggleCollapseExternal!();
      }
    } else {
      setIsCollapsedInternal(false);
    }
  }, [item, entityType, copyInternalId, isControlledMode, isCollapsedExternal, onToggleCollapseExternal]);

  /**
   * Save edited item
   */
  const saveEditedItem = useCallback(() => {
    if (editingItem && onUpdateItem) {
      copyInternalId(item, editingItem);
      onUpdateItem(editingItem);
    }
    setEditMode(false);
  }, [editingItem, onUpdateItem, item, copyInternalId]);

  /**
   * Cancel editing
   */
  const cancelEditing = useCallback(() => {
    setEditMode(false);
  }, []);

  /**
   * Set field value in editing item (supports nested keys like 'a.b.c')
   */
  const setFieldValue = useCallback(
    (fieldKey: string, value: any) => {
      setEditingItem((prevItem: any) => {
        if (!prevItem) return prevItem;

        const result = { ...prevItem };
        copyInternalId(prevItem, result);

        // Support nested keys (a.b.c)
        if (fieldKey.includes('.')) {
          const keys = fieldKey.split('.');
          let current = result;
          keys.slice(0, -1).forEach((k) => {
            if (typeof current[k] !== 'object' || current[k] === null) {
              current[k] = {};
            }
            current = current[k];
          });
          current[keys.at(-1)!] = value;
        } else {
          result[fieldKey] = value;
        }
        return result;
      });
    },
    [copyInternalId]
  );

  return {
    editMode,
    editingItem,
    isCollapsed,
    startEditing,
    saveEditedItem,
    cancelEditing,
    toggleCollapse,
    setFieldValue,
    setEditingItem,
  };
}

export default useEntityPanel;
