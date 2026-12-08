/**
 * SentenceBoundaryMarker Component
 *
 * An inline marker between sentences that appears on hover.
 * Click creates a snap point (drop zone) at this sentence boundary.
 *
 * @since Sentence-Level Snap Zones v2.0
 */

'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface SentenceBoundaryMarkerProps {
  /** Called when the user clicks to create a snap point here */
  onCreateSnapPoint: () => void;
}

export function SentenceBoundaryMarker({ onCreateSnapPoint }: SentenceBoundaryMarkerProps) {
  const { t } = useTranslation();

  return (
    <RichTooltip content={t('export.imagePosition.addSnapPoint', 'Add image position here')} size="compact">
      <button
        type="button"
        onClick={onCreateSnapPoint}
        className="inline-flex items-center justify-center w-5 h-5 mx-0.5 align-middle rounded-full
          text-violet-500 cursor-pointer
          bg-violet-500/15 hover:bg-violet-500/40 focus:bg-violet-500/40
          transition-colors duration-150"
      >
        <Plus className="w-3 h-3" />
      </button>
    </RichTooltip>
  );
}
