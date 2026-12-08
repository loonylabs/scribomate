/**
 * useWhiteboardDialogs Hook
 *
 * Provides pre-configured dialogs for whiteboard privacy controls:
 * - Delete Conversation
 * - Start Over (reset whiteboard)
 *
 * Uses the existing ConfirmDialog context for consistent styling.
 */

import { useCallback } from 'react';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useTranslation } from 'react-i18next';

interface UseWhiteboardDialogsReturn {
  /**
   * Show delete conversation confirmation dialog.
   * Returns true if user confirmed, false if cancelled.
   */
  confirmDeleteConversation: () => Promise<boolean>;

  /**
   * Show start over confirmation dialog.
   * Returns true if user confirmed, false if cancelled.
   */
  confirmStartOver: () => Promise<boolean>;
}

export function useWhiteboardDialogs(): UseWhiteboardDialogsReturn {
  const { confirmAsync } = useConfirmDialog();
  const { t } = useTranslation();

  const confirmDeleteConversation = useCallback(async (): Promise<boolean> => {
    return confirmAsync({
      title: t('whiteboard.delete.title', 'Delete Conversation?'),
      message: t(
        'whiteboard.delete.message',
        'This will permanently delete your conversation history. Extracted prompts and your entry strategy will be preserved. This action cannot be undone.'
      ),
      confirmText: t('whiteboard.delete.confirm', 'Delete'),
      cancelText: t('common.cancel', 'Cancel'),
      destructive: true,
    });
  }, [confirmAsync, t]);

  const confirmStartOver = useCallback(async (): Promise<boolean> => {
    return confirmAsync({
      title: t('whiteboard.startOver.title', 'Start Over?'),
      message: t(
        'whiteboard.startOver.message',
        'This will reset the whiteboard to the beginning. Your conversation and progress will be cleared. Previously extracted prompts will be preserved.'
      ),
      confirmText: t('whiteboard.startOver.confirm', 'Start Over'),
      cancelText: t('common.cancel', 'Cancel'),
      destructive: false,
    });
  }, [confirmAsync, t]);

  return {
    confirmDeleteConversation,
    confirmStartOver,
  };
}

export default useWhiteboardDialogs;
