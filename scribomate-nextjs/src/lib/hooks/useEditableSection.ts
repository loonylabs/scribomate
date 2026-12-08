'use client';

/**
 * useEditableSection - Hook for editing section content via ContentDialog
 *
 * Provides ContentDialog state management and save logic for modes that
 * display generated sections read-only (Story Spark, Whiteboard Story).
 * On save, updates both the database (cnt_book_sections.selected_draft)
 * and the local in-memory state.
 *
 * @since feat/content-dialog-edit-modes
 */

import { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/lib/hooks/useToast';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import type { ContentDialogState } from '@/lib/hooks/useContentDialog';
import type { BookSection } from '@/types/ScribomateBookData';

/**
 * A generic section with content — works for both StorySection and GeneratedWhiteboardSection
 */
interface EditableSection {
  title: string;
  content: string;
  wordCount: number;
}

interface UseEditableSectionOptions {
  /** Book ID for fetching section DB IDs. Required for saving. */
  bookId: string | null;
  /** Callback to update local in-memory section content after save */
  onSectionUpdated: (sectionIndex: number, newContent: string) => void;
}

interface UseEditableSectionResult {
  /** ContentDialog state */
  dialogState: ContentDialogState;
  /** Open the editor for a section at the given index */
  openSectionEditor: (section: EditableSection, sectionIndex: number) => void;
  /** Close the editor */
  closeSectionEditor: () => void;
  /** Save handler for ContentDialog onSave */
  handleSave: (newContent: string) => Promise<void>;
  /** Whether save is in progress */
  isSaving: boolean;
}

const initialDialogState: ContentDialogState = {
  visible: false,
  mode: 'write',
  title: '',
  content: '',
  entityType: 'section',
  fieldKey: 'content',
  item: null,
};

export function useEditableSection({
  bookId,
  onSectionUpdated,
}: UseEditableSectionOptions): UseEditableSectionResult {
  const { t } = useTranslation();
  const toast = useToast();

  const [dialogState, setDialogState] = useState<ContentDialogState>(initialDialogState);
  const [isSaving, setIsSaving] = useState(false);

  // Track which section index is being edited
  const editingSectionIndexRef = useRef<number>(-1);

  // Cache DB section IDs (loaded once per bookId)
  const sectionIdsRef = useRef<string[]>([]);
  const loadedBookIdRef = useRef<string | null>(null);

  /**
   * Load section IDs from DB (lazy, cached per bookId)
   */
  const loadSectionIds = useCallback(async (): Promise<string[]> => {
    if (!bookId) return [];

    // Return cached if same bookId
    if (loadedBookIdRef.current === bookId && sectionIdsRef.current.length > 0) {
      return sectionIdsRef.current;
    }

    try {
      const response = await apiClient.get<{ success: boolean; sections: BookSection[] }>(
        `/api/books/${bookId}/sections`
      );
      if (response.success && response.sections) {
        // Sort by sectionOrder to match in-memory array index
        const sorted = [...response.sections].sort((a, b) => a.sectionOrder - b.sectionOrder);
        sectionIdsRef.current = sorted.map(s => s.id);
        loadedBookIdRef.current = bookId;
        return sectionIdsRef.current;
      }
    } catch (error) {
      logger.error('Failed to load section IDs', {
        context: 'useEditableSection',
        error: String(error),
      });
    }
    return [];
  }, [bookId]);

  /**
   * Open ContentDialog in write mode for a section
   */
  const openSectionEditor = useCallback((section: EditableSection, sectionIndex: number) => {
    editingSectionIndexRef.current = sectionIndex;
    setDialogState({
      visible: true,
      mode: 'write',
      title: section.title,
      content: section.content,
      entityType: 'section',
      fieldKey: 'content',
      item: { title: section.title, content: section.content },
    });
  }, []);

  /**
   * Close the editor
   */
  const closeSectionEditor = useCallback(() => {
    setDialogState(prev => ({ ...prev, visible: false }));
    editingSectionIndexRef.current = -1;
  }, []);

  /**
   * Save edited content to DB and update local state
   */
  const handleSave = useCallback(async (newContent: string) => {
    const sectionIndex = editingSectionIndexRef.current;
    if (sectionIndex < 0) return;

    setIsSaving(true);
    try {
      // Try to persist to DB if bookId is available
      if (bookId) {
        const sectionIds = await loadSectionIds();
        const sectionId = sectionIds[sectionIndex];

        if (sectionId) {
          // Fetch current section to get existing selectedDraft
          const getResponse = await apiClient.get<{ success: boolean; section: BookSection }>(
            `/api/books/sections/${sectionId}`
          );

          if (getResponse.success && getResponse.section) {
            const existingDraft = getResponse.section.selectedDraft;
            const wordCount = newContent.split(/\s+/).filter(Boolean).length;

            await apiClient.patch(`/api/books/sections/${sectionId}`, {
              selectedDraft: {
                ...existingDraft,
                content: newContent,
              },
              wordCount,
            });
          }
        }
      }

      // Update local in-memory state
      onSectionUpdated(sectionIndex, newContent);

      // Update dialog content to reflect saved state
      setDialogState(prev => ({ ...prev, content: newContent }));

      toast.success(t('common.saved', 'Saved'));
    } catch (error) {
      logger.error('Failed to save section content', {
        context: 'useEditableSection',
        error: String(error),
      });
      toast.error(t('common.saveFailed', 'Save failed'));
    } finally {
      setIsSaving(false);
    }
  }, [bookId, loadSectionIds, onSectionUpdated, t, toast]);

  return {
    dialogState,
    openSectionEditor,
    closeSectionEditor,
    handleSave,
    isSaving,
  };
}
