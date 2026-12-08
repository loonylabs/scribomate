/**
 * EpubViewportSelector — Toggle between preview viewport modes.
 *
 * Allows users to preview how their EPUB looks in different reading modes:
 * - Single Page (tablet portrait / phone)
 * - Two-Page Spread (tablet landscape / desktop reader)
 */

'use client';

import React from 'react';
import { Smartphone, BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { useTranslation } from 'react-i18next';

export type EpubViewportMode = 'single' | 'spread';

interface ViewportPreset {
  mode: EpubViewportMode;
  labelKey: string;
  labelDefault: string;
  icon: React.ComponentType<{ className?: string }>;
}

const VIEWPORT_PRESETS: ViewportPreset[] = [
  {
    mode: 'single',
    labelKey: 'export.epub.viewportSingle',
    labelDefault: 'Single Page',
    icon: Smartphone,
  },
  {
    mode: 'spread',
    labelKey: 'export.epub.viewportSpread',
    labelDefault: 'Two-Page Spread',
    icon: BookOpen,
  },
];

interface EpubViewportSelectorProps {
  activeMode: EpubViewportMode;
  onModeChange: (mode: EpubViewportMode) => void;
}

export function EpubViewportSelector({
  activeMode,
  onModeChange,
}: EpubViewportSelectorProps) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-1.5">
      {VIEWPORT_PRESETS.map(({ mode, labelKey, labelDefault, icon: Icon }) => {
        const isActive = activeMode === mode;
        const label = t(labelKey, labelDefault);

        return (
          <RichTooltip key={mode} content={label} size="compact">
            <button
              type="button"
              onClick={() => onModeChange(mode)}
              aria-label={label}
              aria-pressed={isActive}
              className={cn(
                'inline-flex items-center justify-center w-8 h-8 rounded-lg transition-all duration-150',
                isActive
                  ? 'bg-violet-500/20 text-violet-500 ring-1 ring-violet-500/40'
                  : 'bg-highlight text-text-muted hover:bg-highlight-hover hover:text-text-primary'
              )}
            >
              <Icon className="w-4 h-4" />
            </button>
          </RichTooltip>
        );
      })}
    </div>
  );
}
