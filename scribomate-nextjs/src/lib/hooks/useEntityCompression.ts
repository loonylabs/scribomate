// src/lib/hooks/useEntityCompression.ts
/**
 * Hook for managing entity compression (AI prompt optimization).
 *
 * Refactored for Entity Schema: Characters now use WorldContext.
 * Other entities (genre, setting, etc.) still use JSONB book_data.
 * compressionViewPreferences remain in JSONB UI state.
 *
 * @since Entity Schema Refactoring
 */
'use client';

import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '@/lib/logging';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useToast } from '@/lib/hooks/useToast';
import { getCompressionConfig } from '@/lib/config/entities';
import type { CompressionLevel, CompressionData } from '@/lib/config/entities/types';

/** Entity item with optional compression data and ID fields */
interface EntityItem {
  _id?: string;
  id?: string;
  _compression?: CompressionData;
  [key: string]: unknown;
}

interface UseEntityCompressionProps {
  entityType: string;
  item: EntityItem | null;
  onUpdateItem?: (updatedItem: EntityItem) => void;
}

interface UseEntityCompressionResult {
  // Compression state
  isCompressed: boolean;
  compressionData: CompressionData | null;
  showCompressed: boolean;

  // Compression actions
  compressEntity: (level: CompressionLevel) => Promise<void>;
  deleteCompression: () => void;
  toggleView: () => void;

  // UI state
  isCompressing: boolean;
  compressionError: string | null;
}

/**
 * Maps entity type to the key used in compressionViewPreferences
 */
function getCompressionPreferenceKey(entityType: string): string {
  const keyMap: Record<string, string> = {
    'audience': 'audience',
    'audiences': 'audience',
    'character': 'character',
    'characters': 'character',
    'section': 'section',
    'sections': 'section',
    'genre': 'genre',
    'setting': 'setting',
    'plot': 'plot',
    'narrative': 'narrative'
  };
  return keyMap[entityType] || entityType;
}

/**
 * Hook for managing entity compression
 * Handles compression API calls, state management, and view toggle
 */
export function useEntityCompression({
  entityType,
  item,
  onUpdateItem
}: UseEntityCompressionProps): UseEntityCompressionResult {
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressionError, setCompressionError] = useState<string | null>(null);
  const { t } = useTranslation();
  const toast = useToast();

  // Get unified storage
  const { data, updateData, getActiveBookId } = useScribomateBookStorage();

  // Get model and AI params from context (default: gemini-3.1-flash-lite-preview from models.config.ts)
  const { getSelectedModel, getTemperaturePreset, getReasoningEffort } = useModelSelection();

  // Get compression config for this entity
  const compressionConfig = getCompressionConfig(entityType);

  // Determine if this entity type uses per-item preferences
  const isMultiItemEntity = entityType === 'character' || entityType === 'section';
  const itemId = useMemo(() => item?._id || item?.id, [item]);

  // Read compression data from STORAGE for reactivity
  // For multi-item entities (character, section), use the item prop directly
  // These are now stored in database tables (cnt_entities, cnt_book_sections)
  // and passed as props from the context
  const storageItem = useMemo(() => {
    if (isMultiItemEntity) {
      // Characters/sections come from WorldContext/SectionContext via props
      return item;
    }
    // For single entities (genre, setting, etc.), look up from JSONB book_data
    if (!data) return null;
    return (data.book as Record<string, unknown>)[entityType] as EntityItem | undefined;
  }, [data, entityType, isMultiItemEntity, item]);

  // Check if item has compression data
  const isCompressed = !!storageItem?._compression;
  const compressionData = storageItem?._compression || null;

  // Get showCompressed from unified storage
  const preferenceKey = useMemo(() => getCompressionPreferenceKey(entityType), [entityType]);
  const showCompressed = useMemo(() => {
    if (!isCompressed) return false;
    const prefs = data?.ui?.bookCreator?.compressionViewPreferences;
    const prefValue = prefs?.[preferenceKey as keyof typeof prefs];

    // For multi-item entities, look up per-item preference
    if (isMultiItemEntity && itemId && typeof prefValue === 'object') {
      return (prefValue as Record<string, boolean>)[itemId] ?? false;
    }

    // For single entities, use boolean value
    return typeof prefValue === 'boolean' ? prefValue : false;
  }, [data, preferenceKey, isCompressed, isMultiItemEntity, itemId]);

  /**
   * Compress the entity using AI
   */
  const compressEntity = useCallback(async (level: CompressionLevel) => {
    if (!item) {
      logger.warn('Cannot compress: no item provided', { context: 'useEntityCompression', metadata: { entityType } });
      return;
    }

    if (!compressionConfig?.enabled) {
      logger.warn('Compression not enabled for this entity', { context: 'useEntityCompression', metadata: { entityType } });
      return;
    }

    const bookId = getActiveBookId();
    if (!bookId) {
      logger.warn('Cannot compress: no active book', { context: 'useEntityCompression' });
      return;
    }

    setIsCompressing(true);
    setCompressionError(null);

    try {
      // Remove any existing compression data before sending to API
      const { _compression, ...cleanItem } = item;

      // Get AI params from context (default: gemini-3.1-flash-lite-preview from models.config.ts)
      const model = getSelectedModel('generate-compression');
      const temperaturePreset = getTemperaturePreset('generate-compression');
      const reasoningEffort = getReasoningEffort('generate-compression');

      const requestBody = {
        bookId,
        entityType,
        entityData: cleanItem,
        compressionLevel: level, // API expects 'compressionLevel', not 'level'
        model,
        temperaturePreset,
        reasoningEffort,
        bookLanguage: (data?.book?.language as 'de' | 'en') || 'de',
      };

      logger.debug('Compressing entity', { context: 'useEntityCompression', metadata: { entityType, level, dataSize: JSON.stringify(cleanItem).length } });

      // Call compression API
      let result: Record<string, unknown>;
      let quotaInfo: Record<string, unknown> | undefined;

      const r = await postViaJobPipeline<Record<string, unknown>>(
        '/api/ai/compression/entity/initiate',
        requestBody,
        { context: 'useEntityCompression' },
      );
      result = r.data;
      quotaInfo = {
        creditsUsed: r.quotaInfo.creditsUsed,
        costDollars: r.quotaInfo.costDollars,
      };

      logger.debug('Compression successful', { context: 'useEntityCompression', metadata: { entityType, level, reduction: (result.metrics as Record<string, unknown> | undefined)?.reductionPercentage } });

      // Show success toast with credit usage
      if (quotaInfo) {
        toast.successWithQuota(
          t('compression.success', { entityType, defaultValue: 'Entity compressed successfully' }),
          quotaInfo
        );
      } else {
        toast.success(
          t('compression.success', { entityType, defaultValue: 'Entity compressed successfully' })
        );
      }

      // Create compression data
      const newCompressionData: CompressionData = {
        level,
        compressed: result.compressed as string,
        createdAt: new Date().toISOString(),
        metrics: result.metrics as CompressionData['metrics']
      };

      // Update item with compression data
      const updatedItem = {
        ...cleanItem,
        _compression: newCompressionData
      };

      const currentItemId = item._id || item.id;

      // Update storage based on entity type
      if (isMultiItemEntity && currentItemId) {
        // For characters/sections: Use the onUpdateItem callback
        // The parent component (VisualizationContent) routes this to the appropriate context
        if (onUpdateItem) {
          await onUpdateItem(updatedItem);
        }

        // Update compression view preferences in JSONB UI state
        const currentPrefs = data?.ui?.bookCreator?.compressionViewPreferences?.[preferenceKey as keyof typeof data.ui.bookCreator.compressionViewPreferences];
        const prefsObj = (typeof currentPrefs === 'object' && currentPrefs !== null) ? currentPrefs : {};

        await updateData(prev => ({
          ...prev,
          ui: {
            ...prev.ui,
            bookCreator: {
              ...prev.ui.bookCreator,
              compressionViewPreferences: {
                ...prev.ui.bookCreator.compressionViewPreferences,
                [preferenceKey]: { ...prefsObj, [currentItemId]: true }
              }
            }
          }
        }));
      } else {
        // For single entities (genre, setting, etc.): Update JSONB directly
        await updateData(prev => ({
          ...prev,
          book: { ...prev.book, [entityType]: updatedItem },
          ui: {
            ...prev.ui,
            bookCreator: {
              ...prev.ui.bookCreator,
              compressionViewPreferences: {
                ...prev.ui.bookCreator.compressionViewPreferences,
                [preferenceKey]: true
              }
            }
          }
        }));
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Compression failed', { context: 'useEntityCompression', error: errorMessage, metadata: { entityType, level } });
      setCompressionError(errorMessage);
    } finally {
      setIsCompressing(false);
    }
  }, [item, entityType, compressionConfig, preferenceKey, updateData, getActiveBookId, isMultiItemEntity, onUpdateItem, data, t, toast, getSelectedModel, getTemperaturePreset, getReasoningEffort]);

  /**
   * Delete compression data
   */
  const deleteCompression = useCallback(async () => {
    if (!item || !isCompressed) return;

    logger.debug('Deleting compression', { context: 'useEntityCompression', metadata: { entityType } });

    const { _compression, ...itemWithoutCompression } = item;

    if (isMultiItemEntity) {
      // Multi-item entities (character, section) require an itemId
      if (!itemId) {
        logger.warn('Cannot delete compression: no item ID for multi-item entity', { context: 'useEntityCompression' });
        return;
      }
      // For characters/sections: Use the onUpdateItem callback
      if (onUpdateItem) {
        await onUpdateItem(itemWithoutCompression);
      }

      // Update compression view preferences in JSONB UI state
      const currentPrefs = data?.ui?.bookCreator?.compressionViewPreferences?.[preferenceKey as keyof typeof data.ui.bookCreator.compressionViewPreferences];
      const prefsObj = (typeof currentPrefs === 'object' && currentPrefs !== null) ? { ...currentPrefs } as Record<string, boolean> : {} as Record<string, boolean>;
      delete prefsObj[itemId];

      await updateData(prev => ({
        ...prev,
        ui: {
          ...prev.ui,
          bookCreator: {
            ...prev.ui.bookCreator,
            compressionViewPreferences: {
              ...prev.ui.bookCreator.compressionViewPreferences,
              [preferenceKey]: prefsObj
            }
          }
        }
      }));
    } else {
      // For single entities (genre, setting, etc.): Update JSONB directly
      await updateData(prev => ({
        ...prev,
        book: { ...prev.book, [entityType]: itemWithoutCompression },
        ui: {
          ...prev.ui,
          bookCreator: {
            ...prev.ui.bookCreator,
            compressionViewPreferences: {
              ...prev.ui.bookCreator.compressionViewPreferences,
              [preferenceKey]: false
            }
          }
        }
      }));
    }
  }, [item, isCompressed, entityType, updateData, preferenceKey, itemId, isMultiItemEntity, onUpdateItem, data]);

  /**
   * Toggle between compressed and raw view
   */
  const toggleView = useCallback(async () => {
    if (!isCompressed) return;

    logger.debug('Toggling view', { context: 'useEntityCompression', metadata: { entityType, preferenceKey, itemId, currentValue: showCompressed, newValue: !showCompressed } });

    if (isMultiItemEntity && itemId) {
      await updateData(prev => {
        const currentPrefs = prev.ui.bookCreator.compressionViewPreferences[preferenceKey as keyof typeof prev.ui.bookCreator.compressionViewPreferences];
        const prefsObj = (typeof currentPrefs === 'object' && currentPrefs !== null) ? currentPrefs : {};

        return {
          ...prev,
          ui: {
            ...prev.ui,
            bookCreator: {
              ...prev.ui.bookCreator,
              compressionViewPreferences: {
                ...prev.ui.bookCreator.compressionViewPreferences,
                [preferenceKey]: { ...prefsObj, [itemId]: !showCompressed }
              }
            }
          }
        };
      });
    } else {
      await updateData(prev => ({
        ...prev,
        ui: {
          ...prev.ui,
          bookCreator: {
            ...prev.ui.bookCreator,
            compressionViewPreferences: {
              ...prev.ui.bookCreator.compressionViewPreferences,
              [preferenceKey]: !showCompressed
            }
          }
        }
      }));
    }
  }, [isCompressed, showCompressed, entityType, preferenceKey, updateData, isMultiItemEntity, itemId]);

  return {
    isCompressed,
    compressionData,
    showCompressed,
    compressEntity,
    deleteCompression,
    toggleView,
    isCompressing,
    compressionError
  };
}

export default useEntityCompression;
