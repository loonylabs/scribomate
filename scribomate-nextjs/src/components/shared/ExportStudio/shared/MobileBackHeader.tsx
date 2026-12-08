'use client';

import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface MobileBackHeaderProps {
  onBack: () => void;
  title?: string;
  /** Extra Tailwind classes applied to the header root (e.g. for sticky positioning). */
  className?: string;
}

/**
 * Mobile-only (<lg) back navigation header used inside the ExportStudio
 * master-detail-push flow. Hidden on desktop via `lg:hidden`.
 *
 * Atelier-styled: transparent background (inherits the cream sheet bg),
 * warm-brown hairline border, Lora-italic violet-ink back link matching
 * the `InkLink` idiom from the design system.
 */
export function MobileBackHeader({ onBack, title, className = '' }: MobileBackHeaderProps) {
  const { t } = useTranslation();
  return (
    <div
      className={`lg:hidden flex items-center gap-3 h-12 px-4 shrink-0 ${className}`}
      style={{ borderBottom: '1px solid rgba(110,80,40,.18)' }}
    >
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 py-1 text-violet-ink hover:opacity-75 transition-opacity"
        aria-label={t('common.back', 'Zurück')}
      >
        <ChevronLeft className="w-4 h-4" />
        <span className="font-serif italic font-medium text-[15px]">
          {t('common.back', 'Zurück')}
        </span>
      </button>
      {title && (
        <span className="font-serif font-medium text-[15px] text-text-primary truncate">
          {title}
        </span>
      )}
    </div>
  );
}
