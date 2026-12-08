/**
 * POST /api/seo/keywords/suggest
 *
 * Fetches keyword suggestions from YouTube (autocomplete), Spotify
 * (audiobook search) and Apple iTunes (ebook + audiobook search) in
 * parallel, persists the merged result in `seo_keyword_signals` and
 * returns user-facing suggestions with computed opportunity scores.
 *
 * V2 pipeline (Story kwi02):
 *   - Three adapters run in parallel via `Promise.allSettled`.
 *   - Each adapter writes its platform-specific signal columns.
 *   - Ranking uses `computeOpportunityScoreV2` with a content-type lens
 *     (`video` | `audio` | `book`) that the caller can override.
 *
 * Privacy: query strings are persisted without any user linkage (no user id, no
 * session, no IP), so the table holds no personal data.
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, validateBody, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { YouTubeAutocompleteAdapter } from '@/lib/keyword-intelligence/adapters/YouTubeAutocompleteAdapter';
import { SpotifyAdapter } from '@/lib/keyword-intelligence/adapters/SpotifyAdapter';
import { ITunesAdapter } from '@/lib/keyword-intelligence/adapters/iTunesAdapter';
import {
  computeOpportunityScoreV2,
  computeConfidence,
  getSourcePlatforms,
} from '@/lib/keyword-intelligence/ranking';
import { keywordSuggestSchema } from '@/lib/api/schemas/keyword-intelligence.schema';
import type {
  AdapterFetchResult,
  KeywordSignal,
  KeywordSignalUpsert,
  KeywordSuggestion,
  KeywordLanguage,
} from '@/lib/keyword-intelligence/types';

// Single instance per module — adapter state (Spotify token cache) survives requests.
const ytAdapter = new YouTubeAutocompleteAdapter();
const spotifyAdapter = new SpotifyAdapter();
const itunesAdapter = new ITunesAdapter();

export async function POST(request: NextRequest) {
  try {
    // Auth check only — we don't need the user-scoped Supabase client here.
    // `seo_keyword_signals` is a system-wide reference table with no user_id
    // column; all writes go through the service-role admin client so they
    // bypass RLS (users have SELECT policy but no INSERT/UPDATE — they can
    // read but not pollute). See Story kwi03 + RLS migration.
    await requireAuth();
    const supabase = getAdminClient();

    const rawBody = await request.json().catch(() => ({}));
    const validation = validateBody(rawBody, keywordSuggestSchema);
    if (!validation.success) return validation.response;
    const { query, language, contentType, limit } = validation.data;

    // --- 1. Fan out to all three adapters in parallel --------------------
    //
    // YouTube owns the "discovery" step: it expands the query into a list
    // of autocomplete terms. Spotify/iTunes only answer per-query, so we
    // feed them the YouTube terms to get a meaningful multi-platform row
    // for each candidate. If YouTube is down, we still query Spotify/iTunes
    // with the bare user input so the endpoint doesn't degrade to empty.
    const ytResult = await ytAdapter.fetchSuggestions(query, language, limit);
    const queryTerms = ytResult.suggestions.length > 0
      ? ytResult.suggestions.map((s) => s.keyword)
      : [query.toLowerCase().trim()];

    // Spotify + iTunes per-term fan-out (capped at `limit` to protect quotas).
    const spotifyResults = await Promise.allSettled(
      queryTerms.slice(0, limit).map((term) => spotifyAdapter.fetchSuggestions(term, language, 5))
    );
    const itunesResults = await Promise.allSettled(
      queryTerms.slice(0, limit).map((term) => itunesAdapter.fetchSuggestions(term, language, 5))
    );

    // --- 2. Build upsert rows (one per candidate keyword) ----------------
    const now = new Date().toISOString();
    const upsertRows = buildUpsertRows({
      language,
      now,
      ytResult,
      spotifyResults,
      itunesResults,
      fallbackTerms: queryTerms,
    });

    if (upsertRows.length > 0) {
      const { error: upsertError } = await supabase
        .from('seo_keyword_signals')
        .upsert(upsertRows, { onConflict: 'keyword,language' });

      if (upsertError) {
        logger.error('seo_keyword_signals upsert failed', {
          context: 'api/seo/keywords/suggest',
          metadata: { language, count: upsertRows.length, error: upsertError.message },
        });
      }
    }

    // --- 3. Read merged state so we return the latest signals from every
    //       platform, not just what we just wrote (existing rows may have
    //       fresh data from an earlier call that we don't want to lose). --
    const keywords = upsertRows.map((r) => r.keyword);
    let signals: KeywordSignal[] = [];
    if (keywords.length > 0) {
      const { data, error: readError } = await supabase
        .from('seo_keyword_signals')
        .select('*')
        .in('keyword', keywords)
        .eq('language', language);

      if (readError) {
        logger.error('seo_keyword_signals readback failed', {
          context: 'api/seo/keywords/suggest',
          metadata: { error: readError.message },
        });
      } else {
        signals = data ?? [];
      }
    }

    // --- 4. Preserve YouTube rank order in the response -----------------
    const signalMap = new Map(signals.map((s) => [s.keyword, s]));
    const suggestions: KeywordSuggestion[] = keywords
      .map((kw) => signalMap.get(kw))
      .filter((s): s is KeywordSignal => Boolean(s))
      .map((sig) => ({
        keyword: sig.keyword,
        language: sig.language as KeywordLanguage,
        opportunity_score: computeOpportunityScoreV2(sig, contentType),
        confidence: computeConfidence(sig),
        source_platforms: getSourcePlatforms(sig),
      }));

    return NextResponse.json({ suggestions });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'seo/keywords/suggest',
      apiPath: 'POST /api/seo/keywords/suggest',
    });
  }
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * Merge the three adapter responses into one upsert row per candidate
 * keyword.
 *
 * Each position in `fallbackTerms` maps 1:1 to the corresponding
 * Spotify/iTunes result (they were dispatched in the same order).
 */
function buildUpsertRows(args: {
  language: KeywordLanguage;
  now: string;
  ytResult: AdapterFetchResult;
  spotifyResults: PromiseSettledResult<AdapterFetchResult>[];
  itunesResults: PromiseSettledResult<AdapterFetchResult>[];
  fallbackTerms: string[];
}): KeywordSignalUpsert[] {
  const { language, now, ytResult, spotifyResults, itunesResults, fallbackTerms } = args;

  // YouTube rank lookup (keyword → rank).
  const ytRankByKeyword = new Map<string, number>();
  for (const s of ytResult.suggestions) {
    if (typeof s.rank === 'number') ytRankByKeyword.set(s.keyword, s.rank);
  }

  return fallbackTerms.map((term, idx) => {
    const keyword = term.toLowerCase().trim();
    const row: KeywordSignalUpsert = {
      keyword,
      language,
      last_fetched_at: now,
    };

    const ytRank = ytRankByKeyword.get(keyword);
    if (typeof ytRank === 'number') {
      row.yt_rank = ytRank;
      row.yt_last_fetched_at = now;
    }

    const spotify = unwrapFirst(spotifyResults[idx]);
    if (spotify && 'resultCount' in spotify) {
      row.spotify_result_count = spotify.resultCount ?? 0;
      if (typeof spotify.topPopularity === 'number') {
        row.spotify_top_popularity = spotify.topPopularity;
      }
      row.spotify_last_fetched_at = now;
    }

    const itunes = unwrapFirst(itunesResults[idx]);
    if (itunes) {
      row.itunes_book_count = itunes.itunesBookCount ?? 0;
      row.itunes_audiobook_count = itunes.itunesAudiobookCount ?? 0;
      if (typeof itunes.topPopularity === 'number') {
        row.itunes_top_popularity = itunes.topPopularity;
      }
      row.itunes_last_fetched_at = now;
    }

    return row;
  });
}

/** Pull out the first AdapterSuggestion from a settled result, or null. */
function unwrapFirst(
  settled: PromiseSettledResult<AdapterFetchResult> | undefined
): AdapterFetchResult['suggestions'][number] | null {
  if (!settled || settled.status !== 'fulfilled') return null;
  const first = settled.value.suggestions[0];
  return first ?? null;
}
