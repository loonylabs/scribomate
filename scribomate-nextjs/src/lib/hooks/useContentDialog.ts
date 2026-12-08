'use client';

/**
 * useContentDialog - Hook for managing ContentDialog state
 * Simplified version for NextJS without entity config dependency
 */

import { useState, useCallback } from 'react';

export type ContentDialogMode = 'read' | 'write';

export interface ContentDialogState {
  visible: boolean;
  mode: ContentDialogMode;
  title: string;
  content: string;
  entityType: string;
  fieldKey: string;
  item: unknown;
}

const initialState: ContentDialogState = {
  visible: false,
  mode: 'read',
  title: '',
  content: '',
  entityType: '',
  fieldKey: '',
  item: null,
};

export interface UseContentDialogResult {
  dialogState: ContentDialogState;
  openContentViewer: (params: {
    entityType: string;
    fieldKey: string;
    item: Record<string, unknown>;
    mode?: ContentDialogMode;
    title?: string;
  }) => void;
  closeContentViewer: () => void;
  updateContent: (newContent: string) => void;
}

export function useContentDialog(): UseContentDialogResult {
  const [dialogState, setDialogState] = useState<ContentDialogState>(initialState);

  const openContentViewer = useCallback((params: {
    entityType: string;
    fieldKey: string;
    item: Record<string, unknown>;
    mode?: ContentDialogMode;
    title?: string;
  }) => {
    const { entityType, fieldKey, item, mode = 'read', title } = params;

    // Get the actual content value
    const content = (item[fieldKey] as string) || '';

    // Generate title from item data or use provided title
    const dialogTitle = title || (item.title as string) || (item.name as string) || `${entityType}`;

    setDialogState({
      visible: true,
      mode,
      title: dialogTitle,
      content,
      entityType,
      fieldKey,
      item,
    });
  }, []);

  const closeContentViewer = useCallback(() => {
    setDialogState(prev => ({
      ...prev,
      visible: false,
    }));
  }, []);

  const updateContent = useCallback((newContent: string) => {
    setDialogState(prev => ({
      ...prev,
      content: newContent,
    }));
  }, []);

  return {
    dialogState,
    openContentViewer,
    closeContentViewer,
    updateContent,
  };
}

export default useContentDialog;
