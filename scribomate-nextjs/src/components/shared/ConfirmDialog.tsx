'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { Translatable } from '@/lib/types/i18n.types';
import { logger } from '@/lib/logging';

/**
 * ConfirmDialog Component (Web Version)
 *
 * Displays a confirmation dialog using HTML + Tailwind CSS.
 * Automatically connects to ConfirmDialogContext.
 *
 * Features:
 * - Tailwind CSS styling with dark mode support
 * - Icon support (Lucide icons)
 * - Destructive action styling (red for dangerous actions)
 * - i18n support
 * - Keyboard shortcuts (ESC to cancel, Enter to confirm)
 * - Click outside to cancel
 */
export const ConfirmDialog: React.FC = () => {
  const { dialogState } = useConfirmDialog();
  const { t } = useTranslation();

  // Keyboard shortcuts
  useEffect(() => {
    if (!dialogState?.visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dialogState.onCancel();
      } else if (e.key === 'Enter') {
        dialogState.onConfirm();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dialogState]);

  if (!dialogState || !dialogState.visible) {
    return null;
  }

  const {
    title,
    message,
    confirmText,
    cancelText,
    destructive = false,
    onConfirm,
    onCancel,
  } = dialogState;

  // Translate if needed
  const getTranslated = (text: string | Translatable): string => {
    if (typeof text === 'string') {
      return text;
    }
    return t(text.i18nKey, { defaultValue: text.default });
  };

  // Default texts
  const finalConfirmText = confirmText
    ? getTranslated(confirmText)
    : t('common.confirm', { defaultValue: 'Confirm' });
  const finalCancelText = cancelText
    ? getTranslated(cancelText)
    : t('common.cancel', { defaultValue: 'Cancel' });

  // Icon component
  const IconComponent = destructive ? AlertTriangle : HelpCircle;
  const iconColor = destructive ? '#EF4444' : '#6366F1';

  // SSR safety check
  if (typeof document === 'undefined') {
    logger.warn('Attempted to render during SSR', { context: 'ConfirmDialog' });
    return null;
  }

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-message"
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] animate-in fade-in duration-200"
      onClick={onCancel}
    >
      {/* Dialog Container */}
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()} // Prevent closing when clicking inside dialog
      >
        {/* Header with Icon */}
        <div className="flex justify-center pt-8 px-6">
          <div
            className={`
              w-16 h-16 rounded-full flex items-center justify-center
              ${
                destructive
                  ? 'bg-red-500/10'
                  : 'bg-indigo-500/10'
              }
            `}
          >
            <IconComponent
              size={32}
              color={iconColor}
            />
          </div>
        </div>

        {/* Content */}
        <div className="p-6 text-center">
          <h2 id="confirm-dialog-title" className="text-xl font-semibold text-text-primary mb-2">
            {getTranslated(title)}
          </h2>
          <p id="confirm-dialog-message" className="text-base leading-6 text-text-secondary">
            {getTranslated(message)}
          </p>
        </div>

        {/* Footer with Buttons */}
        <div className="flex gap-3 p-6 border-t border-border bg-highlight">
          {/* Cancel Button */}
          <button
            onClick={onCancel}
            className="
              flex-1 px-4 py-3 rounded-lg
              bg-surface
              border border-border
              text-text-secondary
              font-medium text-base
              hover:bg-highlight
              active:bg-highlight-hover
              transition-colors duration-150
              focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500
            "
          >
            {finalCancelText}
          </button>

          {/* Confirm Button */}
          <button
            onClick={onConfirm}
            className={`
              flex-1 px-4 py-3 rounded-lg
              font-semibold text-base text-white
              transition-colors duration-150
              focus:outline-none focus:ring-2 focus:ring-offset-2
              ${
                destructive
                  ? `
                    bg-red-600
                    hover:bg-red-700
                    active:bg-red-800
                    focus:ring-red-500
                  `
                  : `
                    bg-indigo-600
                    hover:bg-indigo-700
                    active:bg-indigo-800
                    focus:ring-indigo-500
                  `
              }
            `}
          >
            {finalConfirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmDialog;
