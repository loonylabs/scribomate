/**
 * Contract implemented by every platform-specific keyword source
 * (YouTube Autocomplete, Spotify Web API, iTunes Search API, …).
 *
 * Adapters are side-effect free — they fetch from an external API and
 * return a normalised result. They never touch the database; persistence
 * is the Service layer's job.
 *
 * Rule: adapters MUST NOT throw on transient errors (network timeouts,
 * parse failures, rate-limits). They return an empty `suggestions` array
 * instead so the orchestrator can continue with the other platforms
 * (graceful degradation).
 */

import type { AdapterFetchResult, KeywordLanguage, KeywordPlatform } from '../types';

export interface KeywordSourceAdapter {
  readonly platform: KeywordPlatform;

  /**
   * Fetch keyword suggestions from the platform for the given query.
   *
   * @param query  User-provided term to search for.
   * @param language  Locale to target (affects region/market parameters).
   * @param limit  Max number of suggestions to return (adapter may return fewer).
   * @returns  Normalised result. `suggestions` is `[]` on any error.
   */
  fetchSuggestions(
    query: string,
    language: KeywordLanguage,
    limit?: number
  ): Promise<AdapterFetchResult>;
}
