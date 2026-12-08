/**
 * Transparency panel that shows — BEFORE the SEO LLM fires — which
 * keywords are going to be injected as mandatory vs. suggested.
 *
 * Story kwi05 — sits above the "Generate SEO" button in the
 * SEOMetadataModal. Queries `/api/ai/seo/book/preview-enrichment`
 * on mount and whenever the content-type changes.
 *
 * Fails soft: if the book has no keywords AND the DB turns up nothing
 * relevant, the panel collapses to a small hint that the LLM will
 * work without keyword research data.
 */

'use client';

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Loader2, Target } from 'lucide-react';
import { KeywordTooltip } from '@/components/PlotManagement/KeywordTooltip';
import type { SeoContentType } from '@/types/ScribomateBookData';
import type { MandatoryKeyword, SuggestedKeyword } from '@/lib/keyword-intelligence/enrichment';

import { apiFetch } from '@/lib/api/apiFetch';
interface EnrichmentPreview {
  mandatory: MandatoryKeyword[];
  suggested: SuggestedKeyword[];
  contentType: SeoContentType;
}

interface Props {
  bookId: string;
  /** Optional — when set, forces the preview to use that lens. */
  contentTypeOverride?: SeoContentType;
}

export const SeoEnrichmentPanel: React.FC<Props> = ({ bookId, contentTypeOverride }) => {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<EnrichmentPreview | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    const params = new URLSearchParams({ bookId });
    if (contentTypeOverride) params.set('contentType', contentTypeOverride);

    apiFetch(`/api/ai/seo/book/preview-enrichment?${params.toString()}`)
      .then((r) => (r.ok ? (r.json() as Promise<EnrichmentPreview>) : null))
      .then((data) => {
        if (cancelled) return;
        setPreview(data);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, contentTypeOverride]);

  if (isLoading) {
    return (
      <div className="bg-panel border border-border rounded-lg p-4 flex items-center gap-2 text-text-muted text-xs">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>
          {t('exportStudio.seoEnrichment.loading', 'Lade Keyword-Recherche...')}
        </span>
      </div>
    );
  }

  if (!preview || (preview.mandatory.length === 0 && preview.suggested.length === 0)) {
    return (
      <div className="bg-panel border border-border rounded-lg p-4 flex items-start gap-2">
        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-text-muted" />
        <p className="text-xs text-text-muted">
          {t(
            'exportStudio.seoEnrichment.noData',
            'Keine Recherche-Keywords für dieses Buch. Die KI generiert ohne Marktdaten — das funktioniert, ist aber weniger präzise. Tipp: im Plot-Management Keywords setzen.'
          )}
        </p>
      </div>
    );
  }

  const lensLabel = t(
    `plotManagement.seoKeywords.contentType.${preview.contentType}`,
    preview.contentType === 'video'
      ? 'Video'
      : preview.contentType === 'audio'
        ? 'Audio'
        : 'Buch'
  );

  return (
    <div className="bg-panel border border-border rounded-lg p-4 space-y-3 text-left">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">
          {t('exportStudio.seoEnrichment.title', 'Recherche-Keywords')}
        </h3>
        <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
          <Target className="w-3 h-3" />
          {t('exportStudio.seoEnrichment.lens', 'Bewertung')}: <strong className="text-text-secondary">{lensLabel}</strong>
        </span>
      </div>

      {preview.mandatory.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {preview.mandatory.map((kw) => (
            kw.opportunity_score !== null ? (
              <KeywordTooltip key={kw.keyword} data={kw} contentType={preview.contentType}>
                <span className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-medium rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/25 cursor-default">
                  <span>{kw.keyword}</span>
                  <span className="tabular-nums text-violet-500 dark:text-violet-400 font-semibold">
                    {kw.opportunity_score}
                  </span>
                </span>
              </KeywordTooltip>
            ) : (
              <span
                key={kw.keyword}
                className="inline-flex items-center pl-3 pr-2 py-1 text-xs font-medium rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/25"
              >
                {kw.keyword}
              </span>
            )
          ))}
        </div>
      )}

      {preview.suggested.length > 0 && (
        <div>
          <h4 className="text-xs uppercase tracking-wider text-text-muted mb-2">
            {t(
              'exportStudio.seoEnrichment.suggested',
              'Vorgeschlagen aus Marktforschung (Top {{count}})',
              { count: Math.min(preview.suggested.length, 10) }
            )}
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {preview.suggested.slice(0, 10).map((s) => (
              <span
                key={s.keyword}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-full bg-surface text-text-secondary border border-border"
                title={t(
                  'exportStudio.seoEnrichment.scoreTitle',
                  'Score {{score}}/100 · Konfidenz {{confidence}}%',
                  { score: s.score, confidence: s.confidence }
                )}
              >
                <span>{s.keyword}</span>
                <span className="tabular-nums text-text-muted">{s.score}</span>
              </span>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
