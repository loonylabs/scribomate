'use client';

import React from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Props {
  keyword: string;
  onRemove: () => void;
  /**
   * Optional slot for trailing content — typically the
   * `KeywordScoreBadge` so each chip shows its opportunity score
   * inline. Rendered before the remove button.
   */
  trailing?: React.ReactNode;
  /** Rendered as a wrapper for tooltip attachment etc. */
  children?: React.ReactNode;
}

/**
 * A selected keyword rendered as a removable chip.
 *
 * All keywords are visually equal (Option B from kwi03 follow-up) —
 * earlier we distinguished primary vs secondary, but that distinction
 * had no downstream effect. A flat list keeps the UX simpler.
 */
export const KeywordChip: React.FC<Props> = ({ keyword, onRemove, trailing, children }) => {
  const { t } = useTranslation();

  return (
    <span className="inline-flex items-center gap-2 pl-3 pr-1 py-1 text-xs font-medium rounded-full border bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/25 relative">
      <span>{keyword}</span>
      {trailing}
      <button
        type="button"
        onClick={onRemove}
        className="rounded-full hover:bg-violet-500/20 p-1 transition-colors"
        aria-label={t('plotManagement.seoKeywords.removeKeyword', 'Keyword entfernen')}
      >
        <X className="w-3 h-3" />
      </button>
      {children}
    </span>
  );
};
