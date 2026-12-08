'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useExportStudio } from '../ExportStudioContext';

export function SimpleModeToggle() {
  const { t } = useTranslation();
  const { simpleMode, setSimpleMode } = useExportStudio();

  return (
    <div className="flex rounded-xl bg-highlight/50 p-1">
      <button
        type="button"
        onClick={() => setSimpleMode(true)}
        className={cn(
          'flex-1 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-widest transition-all',
          simpleMode
            ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400'
            : 'text-text-muted hover:text-text-secondary',
        )}
      >
        {t('exportStudio.modeSimple', 'Einfach')}
      </button>
      <button
        type="button"
        onClick={() => setSimpleMode(false)}
        className={cn(
          'flex-1 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-widest transition-all',
          !simpleMode
            ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400'
            : 'text-text-muted hover:text-text-secondary',
        )}
      >
        {t('exportStudio.modeAdvanced', 'Erweitert')}
      </button>
    </div>
  );
}
