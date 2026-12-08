/**
 * ModeTabs - Generate / Compose mode switcher used in the Thumbnail modal
 * header (desktop) and sheet header (mobile, with `compact`).
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ThumbnailMode = 'generate' | 'compose';

interface ModeTabsProps {
  mode: ThumbnailMode;
  onChange: (m: ThumbnailMode) => void;
  disabled?: boolean;
  /** When true, the tabs stretch to fill their parent (used in mobile sheet). */
  compact?: boolean;
}

export function ModeTabs({ mode, onChange, disabled, compact }: ModeTabsProps) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        'inline-flex rounded-lg border border-border overflow-hidden bg-surface/50',
        compact && 'w-full',
      )}
    >
      <button
        onClick={() => onChange('generate')}
        className={cn(
          'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
          mode === 'generate'
            ? 'bg-violet-500/20 text-violet-400'
            : 'text-text-secondary hover:bg-highlight-hover',
        )}
        disabled={disabled}
      >
        <Sparkles className="h-3.5 w-3.5" />
        {t('export.modeGenerate', 'AI Generate')}
      </button>
      <button
        onClick={() => onChange('compose')}
        className={cn(
          'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
          mode === 'compose'
            ? 'bg-violet-500/20 text-violet-400'
            : 'text-text-secondary hover:bg-highlight-hover',
        )}
        disabled={disabled}
      >
        <Layers className="h-3.5 w-3.5" />
        {t('export.modeCompose', 'Compose')}
      </button>
    </div>
  );
}
