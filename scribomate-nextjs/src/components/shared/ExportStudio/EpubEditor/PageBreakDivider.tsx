/**
 * PageBreakDivider Component
 *
 * Full-width horizontal divider at break positions.
 * Shows page numbers on each side and a delete button.
 *
 * @since EPUB Flow Editor v2.0
 */

'use client';

import React from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface PageBreakDividerProps {
  /** Page number before this break */
  pageNumberBefore: number;
  /** Page number after this break */
  pageNumberAfter: number;
  /** Called when user clicks the delete button */
  onRemove: () => void;
}

export function PageBreakDivider({
  pageNumberBefore,
  pageNumberAfter,
  onRemove,
}: PageBreakDividerProps) {
  const { t } = useTranslation();

  return (
    <div className="relative flex items-center gap-2 my-3 py-1 group/divider">
      {/* Left line */}
      <div className="flex-1 border-t-2 border-dashed border-border" />

      {/* Center label */}
      <span className="text-[11px] font-medium text-text-muted whitespace-nowrap px-2">
        {t('export.epub.pageDivider', 'Page {{before}} | Page {{after}}', {
          before: pageNumberBefore,
          after: pageNumberAfter,
        })}
      </span>

      {/* Right line */}
      <div className="flex-1 border-t-2 border-dashed border-border" />

      {/* Delete button */}
      <RichTooltip
        content={t('export.epub.removePageBreak', 'Remove page break')}
        size="compact"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="opacity-0 group-hover/divider:opacity-100 transition-opacity
            inline-flex items-center justify-center w-5 h-5 rounded-full
            text-text-muted hover:text-red-500 hover:bg-red-500/10"
        >
          <X className="w-3 h-3" />
        </button>
      </RichTooltip>
    </div>
  );
}
