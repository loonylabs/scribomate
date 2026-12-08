'use client';

/**
 * SeriesNavigationPanel - Series list in the navigation sidepanel
 *
 * Shows a list of series with click-to-navigate behavior.
 * Clicking a series navigates to the Series Manager page.
 *
 * @since World Editor Restructure
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { ChevronDown, Library, Plus, ChevronRight } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils';
import type { Series } from '@/types/series.types';

interface SeriesNavigationPanelProps {
  /** List of series for this world */
  series: Series[];
  /** Whether series are loading */
  isLoading?: boolean;
  /** Callback to create a new series */
  onCreateSeries: () => void;
  /** Whether the panel is expanded */
  isExpanded: boolean;
  /** Toggle panel expansion */
  onToggle: () => void;
}

export const SeriesNavigationPanel: React.FC<SeriesNavigationPanelProps> = ({
  series,
  isLoading,
  onCreateSeries,
  isExpanded,
  onToggle,
}) => {
  const { t } = useTranslation();
  const router = useRouter();

  const handleNavigateToSeries = (seriesId: string) => {
    router.push(`/series-manager?seriesId=${seriesId}`);
  };

  return (
    <div className="group">
      {/* Panel Header */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-3 py-3 px-2 hover:bg-highlight rounded-xl transition-all duration-300 cursor-pointer"
      >
        <div className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
          series.length > 0
            ? 'bg-emerald-500/10 text-emerald-500'
            : 'bg-text-muted/10 text-text-muted'
        )}>
          <Library className="w-4 h-4" />
        </div>

        <div className="flex-1 text-left min-w-0">
          <span className="font-serif text-sm font-bold text-text-primary tracking-tight">
            {t('worldEditor.series', 'Series')}
          </span>
          <span className="ml-2 text-xs text-text-muted">
            ({series.length})
          </span>
        </div>

        <ChevronDown
          className={cn(
            'w-4 h-4 text-text-muted transition-transform duration-300 shrink-0',
            isExpanded && 'rotate-180'
          )}
        />
      </button>

      {/* Panel Content (Expanded) */}
      {isExpanded && (
        <div className="mt-1 pl-4 ml-4 border-l border-border/40 space-y-2 pb-2">
          {/* Create Series Button */}
          <div className="py-1">
            <Button
              variant="cta"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                onCreateSeries();
              }}
              className="w-full"
            >
              <Plus className="w-4 h-4" />
              <span>{t('worldEditor.createSeries', 'New Series')}</span>
            </Button>
          </div>

          {isLoading ? (
            <div className="py-4 text-center">
              <div className="w-5 h-5 border-2 border-accent-violet/30 border-t-accent-violet rounded-full animate-spin mx-auto" />
              <p className="text-xs text-text-muted mt-2">
                {t('worldEditor.loadingSeries', 'Loading series...')}
              </p>
            </div>
          ) : series.length === 0 ? (
            /* Empty State */
            <div className="py-4 text-center">
              <Library className="w-8 h-8 text-text-muted/30 mx-auto mb-2" />
              <p className="text-xs text-text-muted">
                {t('worldEditor.noSeries', 'No series yet')}
              </p>
              <p className="text-[10px] text-text-muted/70 mt-1">
                {t('worldEditor.createSeriesHint', 'Create a series to organize your books')}
              </p>
            </div>
          ) : (
            /* Series List */
            <div className="space-y-1">
              {series.map((s) => {
                const isDraft = s.status === 'draft';

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleNavigateToSeries(s.id)}
                    className={cn(
                      'w-full flex items-center gap-3 py-2.5 px-3 rounded-lg transition-all',
                      'hover:bg-highlight-hover border border-transparent',
                      'hover:border-accent-violet/30 group/item'
                    )}
                  >
                    {/* Series Info */}
                    <div className="flex-1 min-w-0 text-left">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-text-primary truncate">
                          {s.title || t('worldEditor.untitledSeries', 'Untitled Series')}
                        </span>
                        <span
                          className={cn(
                            'px-1.5 py-0.5 text-[9px] font-medium rounded-full uppercase tracking-wider shrink-0',
                            isDraft
                              ? 'bg-text-muted/10 text-text-muted'
                              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          {isDraft
                            ? t('worldEditor.statusDraft', 'Draft')
                            : t('worldEditor.statusActive', 'Active')}
                        </span>
                      </div>
                      {s.description && (
                        <p className="text-xs text-text-muted line-clamp-1 mt-0.5">
                          {s.description}
                        </p>
                      )}
                    </div>

                    {/* Navigate Arrow */}
                    <ChevronRight
                      className={cn(
                        'w-4 h-4 text-text-muted shrink-0 transition-all',
                        'group-hover/item:text-accent-violet group-hover/item:translate-x-0.5'
                      )}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SeriesNavigationPanel;
