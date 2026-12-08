'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, BookOpen, PenTool } from 'lucide-react';
import { BookSyncService } from '@/lib/services/bookSync.service';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { useToast } from '@/lib/hooks/useToast';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { Button } from '@/components/design-system';
import { logger } from '@/lib/logging';

interface WorkflowChoiceDialogProps {
  bookId: string;
  onClose: () => void;
}

export const WorkflowChoiceDialog: React.FC<WorkflowChoiceDialogProps> = ({
  bookId,
  onClose,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { activateAndNavigate, isActivating } = useActivateAndNavigate();
  const { isAdmin } = useUserRole();
  const [isNavigating, setIsNavigating] = useState(false);

  const isBusy = isNavigating || isActivating;

  const handleSelect = async (path: string) => {
    try {
      setIsNavigating(true);
      await BookSyncService.updateBookStatus(bookId, 'in_progress');
      await activateAndNavigate(bookId, undefined, path);
      onClose();
    } catch (error) {
      logger.error('Failed to start writing', { context: 'WorkflowChoiceDialog', error: String(error) });
      toast.error(t('plotManagement.workflow.error', 'Failed to start'));
      setIsNavigating(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-panel rounded-2xl shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 className="text-xl font-bold text-text-primary">
            {t('plotManagement.workflow.title', 'How do you want to start?')}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-highlight-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Options — the Book Creator is an admin-only surface, so offering it
            to everyone would end in a redirect back to the dashboard. */}
        <div className="p-6 space-y-3">
          {isAdmin && (
          <button
            onClick={() => handleSelect('/book-creator')}
            disabled={isBusy}
            className="w-full p-4 rounded-xl border-2 border-border hover:border-violet-500/50 bg-panel transition-all text-left group flex items-center gap-4"
          >
            <div className="p-3 rounded-xl bg-violet-500/10 text-violet-500 group-hover:bg-violet-500/20 transition-colors">
              <BookOpen className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-text-primary text-lg">
                {t('plotManagement.workflow.bookCreator', 'Book Creator')}
              </h3>
              <p className="text-sm text-text-secondary">
                {t('plotManagement.workflow.bookCreatorDesc', 'Guided wizard: Genre, Characters, Plot, Narrative')}
              </p>
            </div>
          </button>
          )}

          <button
            onClick={() => handleSelect('/whiteboard')}
            disabled={isBusy}
            className="w-full p-4 rounded-xl border-2 border-border hover:border-violet-500/50 bg-panel transition-all text-left group flex items-center gap-4"
          >
            <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-500 group-hover:bg-emerald-500/20 transition-colors">
              <PenTool className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-text-primary text-lg">
                {t('plotManagement.workflow.whiteboard', 'Whiteboard')}
              </h3>
              <p className="text-sm text-text-secondary">
                {t('plotManagement.workflow.whiteboardDesc', 'Free-form AI conversation and brainstorming')}
              </p>
            </div>
          </button>
        </div>

        {/* Cancel */}
        <div className="px-6 pb-4">
          <Button
            variant="secondary"
            size="md"
            fullWidth
            onClick={onClose}
            disabled={isBusy}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};
