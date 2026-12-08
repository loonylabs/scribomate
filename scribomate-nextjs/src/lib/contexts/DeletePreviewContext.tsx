/**
 * DeletePreviewContext - Context for showing delete preview dialogs
 *
 * Provides a way to show a preview of what will be deleted when an entity
 * is removed, with options to cascade delete related entities.
 *
 * Usage:
 * ```tsx
 * const { showDeletePreview } = useDeletePreview();
 *
 * showDeletePreview({
 *   entityType: 'book',
 *   entityId: bookId,
 *   entityTitle: book.title,
 * }, async (confirmed, cascadeOptions) => {
 *   if (confirmed) {
 *     await deleteBook(bookId, cascadeOptions);
 *   }
 * });
 * ```
 *
 * @since Cascade Delete Strategy Implementation
 */

'use client';

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  ReactNode,
} from 'react';
import type {
  CascadeDeleteOptions,
  BookDeletePreview,
  SeriesDeletePreview,
  EpisodeDeletePreview,
  WorldDeletePreview,
} from '@/types/delete-preview.types';
import { DeletePreviewDialog } from '@/components/shared/DeletePreviewDialog';

// =============================================================================
// Types
// =============================================================================

export type DeleteEntityType = 'book' | 'series' | 'episode' | 'world';

export type DeletePreviewData =
  | { type: 'book'; preview: BookDeletePreview }
  | { type: 'series'; preview: SeriesDeletePreview }
  | { type: 'episode'; preview: EpisodeDeletePreview }
  | { type: 'world'; preview: WorldDeletePreview };

export interface DeletePreviewConfig {
  entityType: DeleteEntityType;
  entityId: string;
  entityTitle: string;
  /** For episodes: the series ID */
  parentId?: string;
}

export type DeletePreviewCallback = (
  confirmed: boolean,
  cascadeOptions?: CascadeDeleteOptions
) => void | Promise<void>;

interface DeletePreviewState {
  visible: boolean;
  config: DeletePreviewConfig | null;
  previewData: DeletePreviewData | null;
  isLoading: boolean;
  error: string | null;
  onResult: DeletePreviewCallback | null;
}

interface DeletePreviewContextType {
  /**
   * Show the delete preview dialog
   * Automatically fetches the preview data from the API
   */
  showDeletePreview: (
    config: DeletePreviewConfig,
    onResult: DeletePreviewCallback
  ) => Promise<void>;

  /** Current dialog state */
  state: DeletePreviewState;

  /** Close the dialog */
  closeDialog: () => void;

  /** Confirm deletion with selected cascade options */
  confirmDelete: (cascadeOptions: CascadeDeleteOptions) => void;
}

// =============================================================================
// Context
// =============================================================================

const DeletePreviewContext = createContext<DeletePreviewContextType | undefined>(
  undefined
);

// =============================================================================
// Empty-check helper
// =============================================================================

function isPreviewEmpty(data: DeletePreviewData): boolean {
  if (data.type !== 'book') return false;
  const { willDelete, canDelete } = data.preview;
  return (
    willDelete.sections === 0 &&
    willDelete.bookEntities === 0 &&
    willDelete.whiteboardSessions === 0 &&
    willDelete.exportJobs === 0 &&
    willDelete.ttiImages === 0 &&
    !canDelete.episode &&
    !canDelete.emptySeries &&
    !canDelete.emptyWorld
  );
}

// =============================================================================
// Provider
// =============================================================================

interface ProviderProps {
  children: ReactNode;
}

export const DeletePreviewProvider: React.FC<ProviderProps> = ({ children }) => {
  const [state, setState] = useState<DeletePreviewState>({
    visible: false,
    config: null,
    previewData: null,
    isLoading: false,
    error: null,
    onResult: null,
  });

  // Fetch preview data from API
  const fetchPreview = useCallback(
    async (config: DeletePreviewConfig): Promise<DeletePreviewData> => {
      let url: string;

      switch (config.entityType) {
        case 'book':
          url = `/api/books/${config.entityId}/delete-preview`;
          break;
        case 'series':
          url = `/api/series/${config.entityId}/delete-preview`;
          break;
        case 'episode':
          if (!config.parentId) {
            throw new Error('Parent series ID required for episode delete preview');
          }
          url = `/api/series/${config.parentId}/episodes/${config.entityId}/delete-preview`;
          break;
        case 'world':
          url = `/api/worlds/${config.entityId}/delete-preview`;
          break;
        default:
          throw new Error(`Unknown entity type: ${config.entityType}`);
      }

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch delete preview: ${response.statusText}`);
      }

      const response_data = await response.json();
      if (!response_data.success) {
        throw new Error(response_data.error?.message || 'Failed to fetch delete preview');
      }

      // API response is wrapped: { success: true, data: { preview: ... } }
      const preview = response_data.data?.preview;

      // Validate that preview data exists and has required structure
      if (!preview) {
        throw new Error('Delete preview data is missing from API response');
      }

      // Validate required fields based on entity type
      if (config.entityType === 'book' && !preview.willDelete) {
        throw new Error('Invalid book delete preview: missing willDelete data');
      }
      if (config.entityType === 'series' && !preview.willDelete) {
        throw new Error('Invalid series delete preview: missing willDelete data');
      }
      if (config.entityType === 'world' && !preview.willDelete) {
        throw new Error('Invalid world delete preview: missing willDelete data');
      }

      return {
        type: config.entityType,
        preview,
      } as DeletePreviewData;
    },
    []
  );

  // Show the delete preview dialog
  const showDeletePreview = useCallback(
    async (config: DeletePreviewConfig, onResult: DeletePreviewCallback) => {
      try {
        const previewData = await fetchPreview(config);

        // Skip modal entirely when there's nothing to show
        if (isPreviewEmpty(previewData)) {
          await onResult(true, {});
          return;
        }

        setState({
          visible: true,
          config,
          previewData,
          isLoading: false,
          error: null,
          onResult,
        });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        setState({
          visible: true,
          config,
          previewData: null,
          isLoading: false,
          error: errorMessage,
          onResult,
        });
      }
    },
    [fetchPreview]
  );

  // Close the dialog
  const closeDialog = useCallback(() => {
    if (state.onResult) {
      state.onResult(false);
    }
    setState({
      visible: false,
      config: null,
      previewData: null,
      isLoading: false,
      error: null,
      onResult: null,
    });
  }, [state.onResult]);

  // Confirm deletion
  const confirmDelete = useCallback(
    (cascadeOptions: CascadeDeleteOptions) => {
      if (state.onResult) {
        state.onResult(true, cascadeOptions);
      }
      setState({
        visible: false,
        config: null,
        previewData: null,
        isLoading: false,
        error: null,
        onResult: null,
      });
    },
    [state.onResult]
  );

  const value = useMemo<DeletePreviewContextType>(
    () => ({
      showDeletePreview,
      state,
      closeDialog,
      confirmDelete,
    }),
    [showDeletePreview, state, closeDialog, confirmDelete]
  );

  return (
    <DeletePreviewContext.Provider value={value}>
      {children}
      <DeletePreviewDialog />
    </DeletePreviewContext.Provider>
  );
};

// =============================================================================
// Hook
// =============================================================================

export const useDeletePreview = (): DeletePreviewContextType => {
  const context = useContext(DeletePreviewContext);
  if (!context) {
    throw new Error('useDeletePreview must be used within a DeletePreviewProvider');
  }
  return context;
};
