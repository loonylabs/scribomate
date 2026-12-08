'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookType } from '@/shared/config/book-types.config';
import type {
  BookLanguage,
  SeoContentType,
  SeoKeywordSelection,
} from '@/types/ScribomateBookData';
import { SEO_KEYWORDS_MAX } from '@/types/ScribomateBookData';
import { mapBookTypeToContentType } from '@/lib/keyword-intelligence/bookTypeMapping';
import { KeywordAutocompleteDropdown } from './KeywordAutocompleteDropdown';
import { KeywordChip } from './KeywordChip';
import { ContentTypeToggle } from './ContentTypeToggle';
import { KeywordScoreBadge } from './KeywordScoreBadge';
import { KeywordTooltip, type KeywordTooltipData } from './KeywordTooltip';

import { apiFetch } from '@/lib/api/apiFetch';
interface Props {
  value: SeoKeywordSelection | undefined;
  onChange: (next: SeoKeywordSelection) => void;
  bookType: BookType | null;
  language: BookLanguage;
}

interface MetaResponse {
  meta: KeywordTooltipData[];
}

/**
 * Container for the "SEO-Suchbegriffe" field in PlotFormDialog.
 *
 * Option-B layout (kwi03 post-QA): flat list of up to 5 equal-weight
 * keywords, no primary/secondary distinction. Each picked keyword
 * carries a score badge + tooltip so the user sees how valuable the
 * keyword is at a glance.
 *
 * Metadata (scores, per-platform signals) is fetched in batch when
 * the keyword list or the content-type changes — the selection itself
 * only persists the string list.
 */
export const SeoKeywordSelector: React.FC<Props> = ({ value, onChange, bookType, language }) => {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [metaByKeyword, setMetaByKeyword] = useState<Record<string, KeywordTooltipData>>({});

  const contentType: SeoContentType = value?.contentType ?? mapBookTypeToContentType(bookType);
  const keywords = useMemo(() => value?.keywords ?? [], [value?.keywords]);
  const reachedLimit = keywords.length >= SEO_KEYWORDS_MAX;

  // Propagate a full selection object on every mutation.
  const commit = useCallback(
    (patch: Partial<SeoKeywordSelection>) => {
      onChange({
        keywords,
        contentType,
        ...patch,
        updatedAt: new Date().toISOString(),
      });
    },
    [keywords, contentType, onChange]
  );

  const handleSelectKeyword = useCallback(
    (keyword: string) => {
      const normalised = keyword.toLowerCase().trim();
      if (!normalised) return;
      if (keywords.includes(normalised)) return;
      if (keywords.length >= SEO_KEYWORDS_MAX) return;
      commit({ keywords: [...keywords, normalised] });
      setInput('');
    },
    [keywords, commit]
  );

  const handleRemove = useCallback(
    (target: string) => {
      commit({ keywords: keywords.filter((k) => k !== target) });
    },
    [keywords, commit]
  );

  // Batch-fetch metadata for all current keywords whenever the list
  // or the lens changes. Aborts in-flight requests if the user types
  // quickly (ChainedAbort).
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    abortRef.current?.abort();

    if (keywords.length === 0) {
      setMetaByKeyword({});
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    apiFetch('/api/seo/keywords/meta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ keywords, language, contentType }),
    })
      .then((r) => (r.ok ? (r.json() as Promise<MetaResponse>) : { meta: [] }))
      .then((data) => {
        const map: Record<string, KeywordTooltipData> = {};
        for (const entry of data.meta ?? []) {
          map[entry.keyword] = entry;
        }
        setMetaByKeyword(map);
      })
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setMetaByKeyword({});
        }
      });

    return () => controller.abort();
  }, [keywords, language, contentType]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="block text-sm font-medium text-text-secondary">
          {t('plotManagement.seoKeywords.label', 'SEO-Suchbegriffe')}
          <span className="ml-2 text-xs text-text-muted font-normal">
            ({keywords.length}/{SEO_KEYWORDS_MAX})
          </span>
        </label>
        <ContentTypeToggle value={contentType} onChange={(next) => commit({ contentType: next })} />
      </div>

      {keywords.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {keywords.map((kw) => {
            const meta = metaByKeyword[kw];
            const chip = (
              <KeywordChip
                keyword={kw}
                onRemove={() => handleRemove(kw)}
                trailing={
                  meta ? (
                    <KeywordScoreBadge
                      score={meta.opportunity_score}
                      confidence={meta.confidence}
                      compact
                    />
                  ) : null
                }
              />
            );
            // Tooltip wraps the entire chip so hovering anywhere on the
            // keyword text OR the score dot opens the detail panel.
            return meta ? (
              <KeywordTooltip key={kw} data={meta} contentType={contentType}>
                {chip}
              </KeywordTooltip>
            ) : (
              <React.Fragment key={kw}>{chip}</React.Fragment>
            );
          })}
        </div>
      )}

      {!reachedLimit && (
        <KeywordAutocompleteDropdown
          input={input}
          onInputChange={setInput}
          language={language}
          contentType={contentType}
          disabledKeywords={keywords}
          onSelect={handleSelectKeyword}
          placeholder={t('plotManagement.seoKeywords.inputPlaceholder', 'Thema tippen...')}
        />
      )}

      <p className="text-xs text-text-muted">
        {reachedLimit
          ? t(
              'plotManagement.seoKeywords.helpLimitReached',
              'Maximum erreicht (5 Keywords).'
            )
          : t(
              'plotManagement.seoKeywords.helpFlat',
              'Wähle bis zu 5 Keywords die dein Thema beschreiben. Hover über ein Keyword für Details.'
            )}
      </p>
    </div>
  );
};
