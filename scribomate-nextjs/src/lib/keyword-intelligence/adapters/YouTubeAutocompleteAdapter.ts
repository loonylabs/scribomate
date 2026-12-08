/**
 * YouTube Autocomplete adapter.
 *
 * Uses the public `suggestqueries.google.com` endpoint — the same one
 * YouTube's own search box uses. The endpoint is undocumented but has
 * been stable for 10+ years and is used by many commercial SEO tools.
 *
 * No API key required. Called strictly server-side so the user's IP is
 * never exposed to Google (Railway server IP is used instead).
 *
 * Response format (JSONP-ish):
 *   ["query",[["suggestion1",0],["suggestion2",0],…],{…}]
 *
 * We parse out the inner `suggestions` array and assign a rank based on
 * position (1 = top).
 */

import { logger } from '@/lib/logging';
import type { KeywordSourceAdapter } from './KeywordSourceAdapter';
import type { AdapterFetchResult, KeywordLanguage } from '../types';

const YT_AUTOCOMPLETE_URL = 'https://suggestqueries.google.com/complete/search';
const DEFAULT_TIMEOUT_MS = 3000;
const USER_AGENT = 'Mozilla/5.0 (compatible; Scribomate-SEO/1.0)';

export class YouTubeAutocompleteAdapter implements KeywordSourceAdapter {
  readonly platform = 'youtube' as const;

  async fetchSuggestions(
    query: string,
    language: KeywordLanguage,
    limit = 15
  ): Promise<AdapterFetchResult> {
    const trimmed = query.trim();
    if (!trimmed) return { platform: this.platform, suggestions: [] };

    const url = new URL(YT_AUTOCOMPLETE_URL);
    url.searchParams.set('client', 'youtube');
    url.searchParams.set('ds', 'yt');
    url.searchParams.set('hl', language);
    url.searchParams.set('q', trimmed);

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

    try {
      const res = await fetch(url.toString(), {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });

      if (!res.ok) {
        return { platform: this.platform, suggestions: [] };
      }

      const text = await res.text();
      const terms = this.parseJsonp(text).slice(0, limit);

      return {
        platform: this.platform,
        suggestions: terms.map((keyword, idx) => ({ keyword, rank: idx + 1 })),
      };
    } catch (error) {
      logger.warn('YouTube autocomplete fetch failed', {
        context: 'YouTubeAutocompleteAdapter',
        metadata: { query: trimmed, error: String(error) },
      });
      return { platform: this.platform, suggestions: [] };
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  /**
   * Parse the JSONP-ish response. Expected shape:
   *   ["original query", [["suggestion", 0], ["suggestion", 0], ...], {...}]
   *
   * Returns the list of suggestion strings. Malformed input returns [].
   */
  private parseJsonp(text: string): string[] {
    // Strip optional JSONP wrapper like `window.google.ac.h(…)`.
    const bracketStart = text.indexOf('[');
    const bracketEnd = text.lastIndexOf(']');
    if (bracketStart === -1 || bracketEnd === -1 || bracketEnd <= bracketStart) {
      return [];
    }
    const arrayBody = text.slice(bracketStart, bracketEnd + 1);

    try {
      const parsed = JSON.parse(arrayBody) as unknown;
      if (!Array.isArray(parsed) || parsed.length < 2) return [];
      const suggestionList = parsed[1];
      if (!Array.isArray(suggestionList)) return [];

      return suggestionList
        .map((entry) => {
          if (typeof entry === 'string') return entry;
          if (Array.isArray(entry) && typeof entry[0] === 'string') return entry[0];
          return null;
        })
        .filter((s): s is string => typeof s === 'string' && s.length > 0);
    } catch {
      return [];
    }
  }
}
