/**
 * Spotify Web API adapter — audiobook search signals.
 *
 * Uses the official `/v1/search` endpoint with `type=audiobook`. Auth
 * is Client Credentials (no user OAuth required). Token is cached
 * in-memory for ~55 minutes (Spotify issues 60-min tokens).
 *
 * Market mapping:
 *   de → DE   (primarily the German catalogue)
 *   en → US   (US catalogue has the widest coverage)
 *
 * Required env vars (must be set in `.env.local` and Railway):
 *   SPOTIFY_CLIENT_ID
 *   SPOTIFY_CLIENT_SECRET
 *
 * When credentials are missing, the adapter returns an empty list
 * (graceful degradation — the orchestrator falls back to the other
 * platforms via the weight-redistribution logic in ranking.ts).
 */

import { logger } from '@/lib/logging';
import type { KeywordSourceAdapter } from './KeywordSourceAdapter';
import type { AdapterFetchResult, KeywordLanguage } from '../types';

const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SEARCH_URL = 'https://api.spotify.com/v1/search';
const DEFAULT_TIMEOUT_MS = 3000;
const TOKEN_BUFFER_SECONDS = 60;

interface TokenCache {
  token: string;
  expiresAt: number;
}

interface SpotifyTokenResponse {
  access_token: string;
  expires_in: number;
}

interface SpotifySearchResponse {
  audiobooks?: {
    total?: number;
    items?: Array<{ popularity?: number }>;
  };
}

export class SpotifyAdapter implements KeywordSourceAdapter {
  readonly platform = 'spotify' as const;
  private tokenCache: TokenCache | null = null;

  async fetchSuggestions(
    query: string,
    language: KeywordLanguage,
    limit = 5
  ): Promise<AdapterFetchResult> {
    const trimmed = query.trim();
    if (!trimmed) return { platform: this.platform, suggestions: [] };

    const token = await this.getAccessToken();
    if (!token) return { platform: this.platform, suggestions: [] };

    const market = language === 'de' ? 'DE' : 'US';
    const url = new URL(SPOTIFY_SEARCH_URL);
    url.searchParams.set('q', trimmed);
    url.searchParams.set('type', 'audiobook');
    url.searchParams.set('market', market);
    url.searchParams.set('limit', String(limit));

    try {
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      });

      if (!res.ok) {
        // 401 → token invalidated on the server side; clear cache so the next call refreshes.
        if (res.status === 401) this.tokenCache = null;
        return { platform: this.platform, suggestions: [] };
      }

      const json = (await res.json()) as SpotifySearchResponse;
      const resultCount = json.audiobooks?.total ?? 0;
      const topPopularity = this.averagePopularity(json.audiobooks?.items ?? []);

      return {
        platform: this.platform,
        suggestions: [
          {
            keyword: trimmed,
            resultCount,
            ...(topPopularity !== null ? { topPopularity } : {}),
          },
        ],
      };
    } catch (error) {
      logger.warn('Spotify search failed', {
        context: 'SpotifyAdapter',
        metadata: { query: trimmed, error: String(error) },
      });
      return { platform: this.platform, suggestions: [] };
    }
  }

  /**
   * Fetch or reuse a cached bearer token via Client Credentials flow.
   * Returns null when credentials are missing or auth fails — caller
   * should treat as "no data from Spotify" rather than a hard error.
   */
  private async getAccessToken(): Promise<string | null> {
    if (this.tokenCache && Date.now() < this.tokenCache.expiresAt) {
      return this.tokenCache.token;
    }

    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      logger.warn('Spotify credentials missing — skipping Spotify signals', {
        context: 'SpotifyAdapter',
      });
      return null;
    }

    try {
      const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const res = await fetch(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      });

      if (!res.ok) {
        logger.warn('Spotify token fetch failed', {
          context: 'SpotifyAdapter',
          metadata: { status: res.status },
        });
        return null;
      }

      const json = (await res.json()) as SpotifyTokenResponse;
      this.tokenCache = {
        token: json.access_token,
        expiresAt: Date.now() + (json.expires_in - TOKEN_BUFFER_SECONDS) * 1000,
      };
      return json.access_token;
    } catch (error) {
      logger.warn('Spotify token request errored', {
        context: 'SpotifyAdapter',
        metadata: { error: String(error) },
      });
      return null;
    }
  }

  private averagePopularity(items: Array<{ popularity?: number }>): number | null {
    const scores = items
      .map((i) => i.popularity)
      .filter((p): p is number => typeof p === 'number');
    if (scores.length === 0) return null;
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  }

  /** Test helper — reset the internal token cache. */
  resetTokenCache(): void {
    this.tokenCache = null;
  }
}
