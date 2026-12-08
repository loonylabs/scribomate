'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { KeywordScoreBadge } from './KeywordScoreBadge';
import type { SeoContentType } from '@/types/ScribomateBookData';

import { apiFetch } from '@/lib/api/apiFetch';
const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 300;
const LIVE_FALLBACK_THRESHOLD = 5;

interface Suggestion {
  keyword: string;
  opportunity_score: number | null;
  confidence: number;
  source_platforms?: string[];
}

interface Props {
  input: string;
  onInputChange: (next: string) => void;
  language: 'de' | 'en';
  contentType: SeoContentType;
  /** Keywords the user already picked — rendered disabled. */
  disabledKeywords: string[];
  /** Selection callback. Parent decides whether to set as primary or secondary. */
  onSelect: (keyword: string) => void;
  /** Placeholder for the input field (i18n-resolved by the parent). */
  placeholder?: string;
}

/**
 * Typeahead for SEO keywords.
 *
 * Lookup strategy (hybrid):
 *   1. Query the DB via `/api/seo/keywords/lookup` (fast, always runs).
 *   2. If fewer than LIVE_FALLBACK_THRESHOLD results came back, fire a
 *      parallel POST `/api/seo/keywords/suggest` to enrich with live
 *      adapter data. Results are merged (dedup by keyword).
 *
 * Both calls are aborted on unmount or input change so stale results
 * never land in state.
 */
export const KeywordAutocompleteDropdown: React.FC<Props> = ({
  input,
  onInputChange,
  language,
  contentType,
  disabledKeywords,
  onSelect,
  placeholder,
}) => {
  const { t } = useTranslation();
  const debouncedInput = useDebouncedValue(input, DEBOUNCE_MS);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Quick lookup for disabled keywords (case-insensitive).
  const disabledSet = useMemo(
    () => new Set(disabledKeywords.map((k) => k.toLowerCase())),
    [disabledKeywords]
  );

  useEffect(() => {
    if (debouncedInput.trim().length < MIN_QUERY_LENGTH) {
      setSuggestions([]);
      return;
    }

    const abort = new AbortController();
    let cancelled = false;
    setIsLoading(true);
    setHighlightIndex(0);

    (async () => {
      try {
        // Step 1: DB-first lookup — fast, no external API calls.
        const dbUrl = `/api/seo/keywords/lookup?q=${encodeURIComponent(debouncedInput)}&language=${language}&contentType=${contentType}`;
        const dbRes = await fetch(dbUrl, { signal: abort.signal });
        const dbJson: { suggestions: Suggestion[] } = dbRes.ok
          ? await dbRes.json()
          : { suggestions: [] };

        if (cancelled) return;
        setSuggestions(dbJson.suggestions);

        // Step 2: live fallback when DB is sparse.
        if (dbJson.suggestions.length < LIVE_FALLBACK_THRESHOLD) {
          const liveRes = await apiFetch('/api/seo/keywords/suggest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: abort.signal,
            body: JSON.stringify({ query: debouncedInput, language, contentType }),
          });

          if (!liveRes.ok) return;
          const liveJson: { suggestions: Suggestion[] } = await liveRes.json();

          if (cancelled) return;
          setSuggestions((prev) => {
            const seen = new Set(prev.map((s) => s.keyword));
            const fresh = liveJson.suggestions.filter((s) => !seen.has(s.keyword));
            return [...prev, ...fresh];
          });
        }
      } catch (err) {
        // Abort is expected when the user keeps typing — no logging needed.
        if ((err as Error).name === 'AbortError') return;
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [debouncedInput, language, contentType]);

  const handleSelect = useCallback(
    (keyword: string) => {
      if (disabledSet.has(keyword.toLowerCase())) return;
      onSelect(keyword);
      onInputChange('');
      setSuggestions([]);
    },
    [disabledSet, onSelect, onInputChange]
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightIndex((i) => (i + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const selected = suggestions[highlightIndex];
      if (selected) handleSelect(selected.keyword);
    } else if (event.key === 'Escape') {
      setSuggestions([]);
    }
  };

  const showDropdown = suggestions.length > 0 || isLoading;

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        role="combobox"
        aria-expanded={showDropdown}
        aria-autocomplete="list"
        aria-controls="seo-keyword-suggestions"
        value={input}
        onChange={(e) => onInputChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder ?? t('plotManagement.seoKeywords.inputPlaceholder', 'Thema tippen...')}
        className="w-full px-3 py-2 text-base bg-surface text-text-primary border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 placeholder:text-text-muted"
      />

      {showDropdown && (
        <div
          id="seo-keyword-suggestions"
          role="listbox"
          className="absolute left-0 right-0 mt-1 bg-panel border border-border rounded-lg shadow-lg max-h-80 overflow-y-auto z-30"
        >
          {isLoading && suggestions.length === 0 && (
            <div className="flex items-center justify-center py-3 text-text-muted gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-sm">
                {t('plotManagement.seoKeywords.loading', 'Lade Vorschläge...')}
              </span>
            </div>
          )}

          {suggestions.map((suggestion, idx) => {
            const isDisabled = disabledSet.has(suggestion.keyword.toLowerCase());
            const isHighlighted = idx === highlightIndex;
            return (
              <button
                key={suggestion.keyword}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                disabled={isDisabled}
                onClick={() => handleSelect(suggestion.keyword)}
                onMouseEnter={() => setHighlightIndex(idx)}
                className={[
                  'w-full flex items-center justify-between gap-3 px-3 py-2 text-left transition-colors',
                  isDisabled
                    ? 'opacity-40 cursor-not-allowed'
                    : isHighlighted
                      ? 'bg-highlight-hover'
                      : 'hover:bg-highlight-hover',
                ].join(' ')}
              >
                <span className="text-text-primary text-sm truncate">{suggestion.keyword}</span>
                <KeywordScoreBadge
                  score={suggestion.opportunity_score}
                  confidence={suggestion.confidence}
                />
              </button>
            );
          })}

          {!isLoading && suggestions.length === 0 && debouncedInput.length >= MIN_QUERY_LENGTH && (
            <div className="py-3 px-3 text-sm text-text-muted">
              {t('plotManagement.seoKeywords.noResults', 'Keine Vorschläge gefunden.')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
