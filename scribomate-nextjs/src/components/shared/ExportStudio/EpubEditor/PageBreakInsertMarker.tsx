/**
 * PageBreakInsertMarker Component
 *
 * Inline "+" button between sentences for inserting page breaks.
 * Adapted from SentenceBoundaryMarker.tsx — same hover-opacity pattern:
 * invisible → faint on paragraph hover → full on direct hover.
 *
 * @since EPUB Flow Editor v2.0
 */

'use client';

import React from 'react';
import { Scissors } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface PageBreakInsertMarkerProps {
  onInsert: () => void;
}

export function PageBreakInsertMarker({ onInsert }: PageBreakInsertMarkerProps) {
  const { t } = useTranslation();

  return (
    <RichTooltip
      content={t('export.epub.insertPageBreak', 'Insert page break here')}
      size="compact"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onInsert();
        }}
        className="inline-flex items-center justify-center w-5 h-5 mx-0.5 align-middle rounded-full
          opacity-0 hover:opacity-100 focus:opacity-100
          text-violet-500 hover:bg-violet-500/20 focus:bg-violet-500/20
          transition-opacity duration-150 cursor-pointer
          group-hover/paragraph:opacity-30"
      >
        <Scissors className="w-3 h-3" />
      </button>
    </RichTooltip>
  );
}
