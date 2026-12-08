'use client';

/**
 * CharacterDataHierarchyModal — in-context manual for the R40 4-level
 * character-data model. Opened from the info-icon in CharacterDetail's
 * header. Renders the same content as CharacterDataHierarchyTooltip but
 * in a proper modal so the user can read the full tables without the
 * hover-disappears-on-mouse-leave problem.
 *
 * @since R40 phase 8
 */

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CharacterDataHierarchyTooltip } from './CharacterDataHierarchyTooltip';

interface CharacterDataHierarchyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CharacterDataHierarchyModal({ isOpen, onClose }: CharacterDataHierarchyModalProps) {
  const { t } = useTranslation();
  const mouseDownOnBackdropRef = useRef(false);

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

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="character-data-hierarchy-modal-title"
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-[9999] animate-in fade-in duration-200"
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) onClose();
      }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-3xl w-full mx-4 overflow-hidden
                   animate-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-violet-500" />
            <h2
              id="character-data-hierarchy-modal-title"
              className="text-base font-semibold text-text-primary"
            >
              {t('export.charactersDataHierarchyTitle', 'Character-Daten: 4-Ebenen-Hierarchie (R40)')}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-highlight transition-colors flex-shrink-0"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5 text-text-secondary" />
          </button>
        </div>

        {/* Body — reuse the tooltip component's content structure */}
        <div className="p-4 overflow-y-auto flex-1">
          <CharacterDataHierarchyTooltip />
        </div>
      </div>
    </div>,
    document.body,
  );
}
