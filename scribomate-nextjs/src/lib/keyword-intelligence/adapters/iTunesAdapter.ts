/**
 * iTunes Search API adapter — ebook + audiobook signals.
 *
 * Uses the public `itunes.apple.com/search` endpoint. No API key,
 * no quota, no auth. One query = two parallel calls (entity=ebook +
 * entity=audiobook) so we get separate counts for both formats.
 *
 * Country mapping:
 *   de → DE  (German iTunes Store)
 *   en → US  (US store, largest catalogue)
 *
 * Popularity proxy:
 *   Apple doesn't expose a single popularity integer, so we compute
 *   one from `averageUserRating * log10(userRatingCount + 1) * 20`.
 *   This scales a popular-with-good-reviews item into the 0-100
 *   range while penalising low-review-count items (even if their
 *   rating is high).
 */

import { logger } from '@/lib/logging';
import type { KeywordSourceAdapter } from './KeywordSourceAdapter';
import type { AdapterFetchResult, KeywordLanguage } from '../types';

const ITUNES_SEARCH_URL = 'https://itunes.apple.com/search';
const DEFAULT_TIMEOUT_MS = 3000;

type ItunesEntity = 'ebook' | 'audiobook';

interface ItunesResult {
  averageUserRating?: number;
  userRatingCount?: number;
}

interface ItunesSearchResponse {
  resultCount: number;
  results: ItunesResult[];
}

interface EntityResult {
  count: number;
  topPopularity: number | null;
}

export class ITunesAdapter implements KeywordSourceAdapter {
  readonly platform = 'itunes' as const;

  async fetchSuggestions(
    query: string,
    language: KeywordLanguage,
    limit = 5
  ): Promise<AdapterFetchResult> {
    const trimmed = query.trim();
    if (!trimmed) return { platform: this.platform, suggestions: [] };

    const country = language === 'de' ? 'DE' : 'US';

    const [ebookResult, audiobookResult] = await Promise.allSettled([
      this.fetchEntity(trimmed, country, 'ebook', limit),
      this.fetchEntity(trimmed, country, 'audiobook', limit),
    ]);

    const ebook = this.unwrap(ebookResult);
    const audiobook = this.unwrap(audiobookResult);

    // If BOTH calls failed, treat as no data at all.
    if (!ebook && !audiobook) {
      return { platform: this.platform, suggestions: [] };
    }

    // Combined popularity: average the two top-popularity values when present.
    const populated = [ebook?.topPopularity, audiobook?.topPopularity].filter(
      (p): p is number => typeof p === 'number'
    );
    const combinedPopularity =
      populated.length > 0
        ? Math.round(populated.reduce((a, b) => a + b, 0) / populated.length)
        : null;

    return {
      platform: this.platform,
      suggestions: [
        {
          keyword: trimmed,
          resultCount: (ebook?.count ?? 0) + (audiobook?.count ?? 0),
          itunesBookCount: ebook?.count ?? 0,
          itunesAudiobookCount: audiobook?.count ?? 0,
          ...(combinedPopularity !== null ? { topPopularity: combinedPopularity } : {}),
        },
      ],
    };
  }

  private async fetchEntity(
    query: string,
    country: string,
    entity: ItunesEntity,
    limit: number
  ): Promise<EntityResult | null> {
    const url = new URL(ITUNES_SEARCH_URL);
    url.searchParams.set('term', query);
    url.searchParams.set('country', country);
    url.searchParams.set('media', 'books');
    url.searchParams.set('entity', entity);
    url.searchParams.set('limit', String(limit));

    try {
      const res = await fetch(url.toString(), {
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      });

      if (!res.ok) return null;

      const json = (await res.json()) as ItunesSearchResponse;
      const topPopularity = this.computePopularity(json.results ?? []);
      return {
        count: json.resultCount ?? 0,
        topPopularity,
      };
    } catch (error) {
      logger.warn('iTunes fetch failed', {
        context: 'ITunesAdapter',
        metadata: { query, entity, country, error: String(error) },
      });
      return null;
    }
  }

  /**
   * Popularity score derived from the top results' rating signals.
   *
   * Formula per item: `rating * log10(count + 1) * 20`
   *   - A book with 5.0 stars and 1000 reviews → 5 * 3 * 20 = 300 → clamped to 100.
   *   - A book with 4.5 stars and 10 reviews → 4.5 * 1 * 20 = 90.
   *   - A book with 5.0 stars and 0 reviews → 5 * 0 * 20 = 0 (correctly penalised).
   *
   * We clamp to 0-100 and average across the top N items we received.
   */
  private computePopularity(items: ItunesResult[]): number | null {
    if (items.length === 0) return null;

    const scores = items
      .map((r) => {
        const rating = r.averageUserRating ?? 0;
        const count = r.userRatingCount ?? 0;
        const raw = rating * Math.log10(count + 1) * 20;
        return Math.max(0, Math.min(100, raw));
      })
      .filter((s) => s > 0);

    if (scores.length === 0) return null;
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  }

  private unwrap<T>(settled: PromiseSettledResult<T>): T | null {
    return settled.status === 'fulfilled' ? settled.value : null;
  }
}
