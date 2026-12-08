'use client';

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { MultiVoiceEditorCore } from './MultiVoiceEditorCore';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { IconButton } from '@/components/design-system/IconButton';
import type { Locale } from '@/lib/ai/schemas/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  sectionId: string;
  bookId: string;
  sectionText: string;
  sectionName: string;
  bookLanguage: Locale;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  canNavigatePrev?: boolean;
  canNavigateNext?: boolean;
  prevSectionName?: string;
  nextSectionName?: string;
}

export const MultiVoiceEditor: React.FC<Props> = ({
  isOpen, onClose, sectionId, bookId, sectionText, sectionName, bookLanguage,
  onNavigatePrev, onNavigateNext, canNavigatePrev, canNavigateNext,
  prevSectionName, nextSectionName,
}) => {
  const { t } = useTranslation();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/80 flex flex-col"
      onClick={onClose}
    >
      <div
        className="w-screen h-screen bg-surface flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`${t('voice.editor.title')} — ${sectionName}`}
      >
        <header className="flex items-center justify-between px-6 py-3 border-b border-border shrink-0">
          <div>
            <h2 className="text-lg font-bold text-text-primary">{t('voice.editor.title')}</h2>
            <p className="text-xs text-text-muted truncate">{sectionName}</p>
          </div>
          <div className="flex items-center gap-2">
            {(onNavigatePrev || onNavigateNext) && (
              <>
                <IconButton
                  onClick={onNavigatePrev}
                  disabled={!canNavigatePrev}
                  size="sm"
                  styleMode="outline"
                  rounded="full"
                  tooltip={prevSectionName ?? t('voice.editor.previousSection')}
                >
                  <ChevronLeft className="w-4 h-4" />
                </IconButton>
                <IconButton
                  onClick={onNavigateNext}
                  disabled={!canNavigateNext}
                  size="sm"
                  styleMode="outline"
                  rounded="full"
                  tooltip={nextSectionName ?? t('voice.editor.nextSection')}
                >
                  <ChevronRight className="w-4 h-4" />
                </IconButton>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('voice.editor.close')}
              className="p-1 rounded-md hover:bg-highlight-hover text-text-secondary"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-hidden">
          <ErrorBoundary onReset={onClose}>
            <MultiVoiceEditorCore
              sectionId={sectionId}
              bookId={bookId}
              locale={bookLanguage}
              sectionText={sectionText}
            />
          </ErrorBoundary>
        </div>
      </div>
    </div>,
    document.body,
  );
};
