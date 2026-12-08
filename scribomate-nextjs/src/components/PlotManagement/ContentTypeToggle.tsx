'use client';

import React from 'react';
import { Video, Headphones, BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { SeoContentType } from '@/types/ScribomateBookData';

interface Props {
  value: SeoContentType;
  onChange: (value: SeoContentType) => void;
  /** Compact layout for inline placement (icons only, smaller padding). */
  compact?: boolean;
}

const OPTIONS: Array<{ value: SeoContentType; icon: React.ComponentType<{ className?: string }>; labelKey: string; fallback: string }> = [
  { value: 'video', icon: Video, labelKey: 'plotManagement.seoKeywords.contentType.video', fallback: 'Video' },
  { value: 'audio', icon: Headphones, labelKey: 'plotManagement.seoKeywords.contentType.audio', fallback: 'Audio' },
  { value: 'book', icon: BookOpen, labelKey: 'plotManagement.seoKeywords.contentType.book', fallback: 'Buch' },
];

/**
 * Three-way switch for the SEO content-type lens. The same keyword
 * data produces different opportunity scores depending on the lens —
 * users can compare all three at a glance.
 */
export const ContentTypeToggle: React.FC<Props> = ({ value, onChange, compact = false }) => {
  const { t } = useTranslation();

  return (
    <div
      role="radiogroup"
      aria-label={t('plotManagement.seoKeywords.contentType.label', 'Content-Typ')}
      className="inline-flex rounded-lg bg-highlight/50 p-0.5"
    >
      {OPTIONS.map(({ value: optionValue, icon: Icon, labelKey, fallback }) => {
        const isActive = value === optionValue;
        return (
          <button
            key={optionValue}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => onChange(optionValue)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition-all',
              compact ? 'px-2 py-1' : 'px-3 py-1.5',
              isActive
                ? 'bg-panel text-violet-600 dark:text-violet-400 shadow-sm'
                : 'text-text-muted hover:text-text-secondary'
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {!compact && <span>{t(labelKey, fallback)}</span>}
          </button>
        );
      })}
    </div>
  );
};
