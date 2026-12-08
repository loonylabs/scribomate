'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SeoContentType } from '@/types/ScribomateBookData';

/**
 * Shape of a single meta entry returned by `/api/seo/keywords/meta`.
 * Kept in sync with the route's `KeywordMeta` type so consumers can
 * pass the batch-response rows straight into this component.
 */
export interface KeywordTooltipData {
  keyword: string;
  language: 'de' | 'en';
  opportunity_score: number | null;
  confidence: number;
  source_platforms: Array<'youtube' | 'spotify' | 'itunes'>;
  yt_rank: number | null;
  spotify_result_count: number | null;
  spotify_top_popularity: number | null;
  itunes_book_count: number | null;
  itunes_audiobook_count: number | null;
  itunes_top_popularity: number | null;
}

interface Props {
  data: KeywordTooltipData;
  contentType: SeoContentType;
  children: React.ReactNode;
}

/**
 * Opens on hover/focus of the wrapped child (typically a score badge)
 * and reveals a dense data-rich breakdown of a picked keyword:
 *
 *   - Headline score + qualitative label
 *   - Confidence label (how many platforms contributed)
 *   - Per-platform raw signals
 *   - Lens under which the score was computed
 *
 * We don't use a portal — for now positioning via absolute + small
 * offset is good enough inside the PlotFormDialog. If it needs to
 * escape a `overflow: hidden` container later, migrate to Radix or a
 * React Portal.
 */
export const KeywordTooltip: React.FC<Props> = ({ data, contentType, children }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
      onFocus={() => setIsOpen(true)}
      onBlur={() => setIsOpen(false)}
    >
      {children}

      {isOpen && (
        <div
          role="tooltip"
          className={cn(
            'absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 z-40',
            'bg-panel text-text-primary border border-border rounded-lg shadow-xl p-3',
            'pointer-events-none text-left'
          )}
        >
          <ScoreHeadline score={data.opportunity_score} />
          <ConfidenceLine confidence={data.confidence} />

          <div className="mt-3 space-y-1 border-t border-border pt-2">
            <PlatformRow
              label={t('plotManagement.seoKeywords.tooltip.youtube', 'YouTube')}
              detail={formatYoutube(data.yt_rank, t)}
            />
            <PlatformRow
              label={t('plotManagement.seoKeywords.tooltip.spotify', 'Spotify')}
              detail={formatSpotify(data.spotify_result_count, data.spotify_top_popularity, t)}
            />
            <PlatformRow
              label={t('plotManagement.seoKeywords.tooltip.apple', 'Apple')}
              detail={formatItunes(
                data.itunes_book_count,
                data.itunes_audiobook_count,
                t
              )}
            />
          </div>

          <div className="mt-3 pt-2 border-t border-border flex items-center gap-1.5 text-xs text-text-muted">
            <Target className="w-3 h-3" />
            <span>
              {t('plotManagement.seoKeywords.tooltip.lens', 'Bewertet als')}{' '}
              <strong className="text-text-secondary">
                {t(
                  `plotManagement.seoKeywords.contentType.${contentType}`,
                  contentType === 'video' ? 'Video' : contentType === 'audio' ? 'Audio' : 'Buch'
                )}
              </strong>
            </span>
          </div>
        </div>
      )}
    </span>
  );
};

// ─── Internals ───────────────────────────────────────────────────────────────

const HIGH = 70;
const MID = 40;

const ScoreHeadline: React.FC<{ score: number | null }> = ({ score }) => {
  const { t } = useTranslation();

  const label =
    score === null
      ? t('plotManagement.seoKeywords.tooltip.noData', 'Keine Daten')
      : score >= HIGH
        ? t('plotManagement.seoKeywords.tooltip.labelHigh', 'Gute Chance')
        : score >= MID
          ? t('plotManagement.seoKeywords.tooltip.labelMid', 'Mittel')
          : t('plotManagement.seoKeywords.tooltip.labelLow', 'Schwer');

  const color =
    score === null
      ? 'bg-text-muted'
      : score >= HIGH
        ? 'bg-success'
        : score >= MID
          ? 'bg-warning'
          : 'bg-danger';

  return (
    <div className="flex items-center gap-2">
      <span className={cn('inline-block w-2.5 h-2.5 rounded-full', color)} aria-hidden="true" />
      <span className="text-sm font-semibold">
        {score === null ? '—' : score} · {label}
      </span>
    </div>
  );
};

const ConfidenceLine: React.FC<{ confidence: number }> = ({ confidence }) => {
  const { t } = useTranslation();
  const available = Math.round((confidence / 100) * 3);

  return (
    <div className="text-xs text-text-muted mt-0.5">
      {t('plotManagement.seoKeywords.tooltip.confidence', 'Basis: {{available}} von 3 Datenquellen', {
        available,
      })}
    </div>
  );
};

const PlatformRow: React.FC<{ label: string; detail: string }> = ({ label, detail }) => (
  <div className="flex items-baseline justify-between gap-2 text-xs">
    <span className="text-text-secondary font-medium min-w-[3.5rem]">{label}</span>
    <span className="text-text-muted text-right">{detail}</span>
  </div>
);

function formatYoutube(ytRank: number | null, t: TFunction): string {
  if (ytRank === null) {
    return t('plotManagement.seoKeywords.tooltip.notInAutocomplete', 'nicht in Autocomplete');
  }
  return t('plotManagement.seoKeywords.tooltip.ytRank', 'Position #{{rank}}', { rank: ytRank });
}

function formatSpotify(
  resultCount: number | null,
  popularity: number | null,
  t: TFunction
): string {
  if (resultCount === null) {
    return t('plotManagement.seoKeywords.tooltip.noData', 'Keine Daten');
  }
  if (resultCount === 0) {
    return t('plotManagement.seoKeywords.tooltip.zeroResults', '0 Treffer');
  }
  const base = t('plotManagement.seoKeywords.tooltip.spotifyCount', '{{count}} Hörbücher', {
    count: resultCount,
  });
  if (popularity !== null && popularity > 0) {
    return t(
      'plotManagement.seoKeywords.tooltip.withPopularity',
      '{{base}} · Top-Score {{popularity}}',
      { base, popularity }
    );
  }
  return base;
}

function formatItunes(
  bookCount: number | null,
  audiobookCount: number | null,
  t: TFunction
): string {
  if (bookCount === null && audiobookCount === null) {
    return t('plotManagement.seoKeywords.tooltip.noData', 'Keine Daten');
  }
  const b = bookCount ?? 0;
  const a = audiobookCount ?? 0;
  if (b === 0 && a === 0) {
    return t('plotManagement.seoKeywords.tooltip.zeroResults', '0 Treffer');
  }
  return t('plotManagement.seoKeywords.tooltip.itunesCounts', '{{b}} eBooks / {{a}} Hörbücher', {
    b,
    a,
  });
}
