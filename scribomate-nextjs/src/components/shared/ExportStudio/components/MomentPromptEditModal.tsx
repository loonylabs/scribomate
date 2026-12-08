/**
 * MomentPromptEditModal - Edit optimized TTI prompt for a moment
 *
 * Shows editable textarea for the optimized prompt with a regenerate button,
 * and read-only original scene description below.
 * Uses portal pattern (same as ImagePreviewModal).
 */

'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, RefreshCw, Loader2 } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import type { SectionMoment } from '@/shared/types/tti.moment.types';

interface MomentPromptEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  moment: SectionMoment;
  onSave: (newPrompt: string) => Promise<void>;
  onRegenerate: () => Promise<string>;
}

export function MomentPromptEditModal({
  isOpen,
  onClose,
  moment,
  onSave,
  onRegenerate,
}: MomentPromptEditModalProps) {
  const { t } = useTranslation();
  const [editingPrompt, setEditingPrompt] = useState(moment.optimizedPrompt || '');
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Reset prompt when moment changes
  useEffect(() => {
    setEditingPrompt(moment.optimizedPrompt || '');
  }, [moment.optimizedPrompt]);

  // Handle escape key + body scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    try {
      const newPrompt = await onRegenerate();
      setEditingPrompt(newPrompt);
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(editingPrompt);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-edit-title"
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-[9999]
                 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-7xl w-full mx-4 overflow-hidden
                   animate-in zoom-in-95 duration-200 max-h-[95vh] min-h-[75vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 id="prompt-edit-title" className="text-lg font-semibold text-text-primary truncate pr-4">
            {t('illustration.editPrompt', 'Edit Prompt')} — {moment.title}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-highlight transition-colors flex-shrink-0"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5 text-text-secondary" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Optimized Prompt (editable) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-medium text-text-primary">
                {t('illustration.optimizedPrompt', 'Optimized Prompt')}
              </label>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleRegenerate}
                disabled={isRegenerating || isSaving}
              >
                {isRegenerating ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                )}
                {t('illustration.regeneratePrompt', 'Regenerate')}
              </Button>
            </div>
            <textarea
              value={editingPrompt}
              onChange={(e) => setEditingPrompt(e.target.value)}
              disabled={isRegenerating}
              className="w-full h-72 p-3 rounded-lg border border-border bg-surface
                        text-sm text-text-primary font-mono resize-y
                        focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary
                        disabled:opacity-50 disabled:cursor-not-allowed"
              placeholder={t('illustration.promptPlaceholder', 'Enter TTI prompt...')}
            />
          </div>

          {/* Original Scene Description (read-only) */}
          <div>
            <label className="text-sm font-medium text-text-secondary mb-1.5 block">
              {t('illustration.originalDescription', 'Original Scene Description')}
            </label>
            <div className="p-3 rounded-lg bg-surface/50 border border-border/50">
              <p className="text-sm text-text-secondary whitespace-pre-wrap">
                {moment.description}
              </p>
              {(moment.mood || (moment.visualElements && moment.visualElements.length > 0)) && (
                <div className="mt-2 pt-2 border-t border-border/30 space-y-1">
                  {moment.mood && (
                    <p className="text-xs text-text-muted">
                      <span className="font-medium">Mood:</span> {moment.mood}
                    </p>
                  )}
                  {moment.visualElements && moment.visualElements.length > 0 && (
                    <p className="text-xs text-text-muted">
                      <span className="font-medium">Elements:</span> {moment.visualElements.join(', ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 border-t border-border flex-shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isSaving}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            size="sm"
            onClick={handleSave}
            disabled={isSaving || isRegenerating || !editingPrompt.trim()}
          >
            {isSaving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
            {t('common.save', 'Save')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
