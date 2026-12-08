/**
 * Pre-flight keyword enrichment for the SEO generation pipeline.
 *
 * Before the SEO LLM is called, this service pulls:
 *   - `mandatory`: keywords the user explicitly picked in PlotFormDialog.
 *     These MUST appear in the generated title + tags.
 *   - `suggested`: additional high-score keywords from `seo_keyword_signals`
 *     that prefix-match the book's title/genre/audience. Passed to the LLM
 *     as "bevorzugt, aber nicht Pflicht" ("preferred, but not mandatory").
 *
 * If neither list has content (old book, no user keywords, empty DB),
 * the caller skips the enrichment block entirely and the UseCase
 * behaves as it did before keyword enrichment existed — zero regression
 * for legacy data.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import {
  computeOpportunityScoreV2,
  computeConfidence,
  getSourcePlatforms,
} from './ranking';
import type { ContentTypeLens, KeywordLanguage, KeywordPlatform, KeywordSignal } from './types';
import type { SeoKeywordSelection } from '@/types/ScribomateBookData';
import type { Database } from '@/lib/supabase/database.types';

type EnrichmentClient = SupabaseClient<Database>;

const MIN_SCORE = 40;
const MIN_CONFIDENCE = 33;
const SUGGESTED_LIMIT = 15;
const PER_TERM_CANDIDATE_LIMIT = 25;

const COMMON_WORDS_DE = new Set([
  'der',
  'die',
  'das',
  'den',
  'dem',
  'des',
  'ein',
  'eine',
  'einer',
  'eines',
  'einem',
  'einen',
  'und',
  'oder',
  'aber',
  'wenn',
  'dann',
  'für',
  'von',
  'mit',
  'auf',
  'aus',
  'bei',
  'zum',
  'zur',
]);

const COMMON_WORDS_EN = new Set([
  'the',
  'and',
  'or',
  'but',
  'when',
  'then',
  'with',
  'from',
  'for',
  'into',
  'onto',
  'upon',
]);

export interface SuggestedKeyword {
  keyword: string;
  score: number;
  confidence: number;
}

/** Mandatory keyword with full signal data for the transparency tooltip. */
export interface MandatoryKeyword {
  keyword: string;
  opportunity_score: number | null;
  confidence: number;
  language: KeywordLanguage;
  source_platforms: KeywordPlatform[];
  yt_rank: number | null;
  spotify_result_count: number | null;
  spotify_top_popularity: number | null;
  itunes_book_count: number | null;
  itunes_audiobook_count: number | null;
  itunes_top_popularity: number | null;
}

export interface EnrichedKeywords {
  mandatory: MandatoryKeyword[];
  suggested: SuggestedKeyword[];
  debug?: {
    sourceQueries: string[];
    candidateCount: number;
  };
}

export interface EnrichmentInput {
  bookTitle: string;
  genre?: string;
  audience?: string;
  userKeywords?: SeoKeywordSelection;
  contentType: ContentTypeLens;
  language: KeywordLanguage;
  /**
   * Service-role Supabase client. Inject from `/initiate` workers (R108) so
   * the query path is consistent with the rest of the LLM-job pipeline and
   * not subject to admin-singleton pollution between Vitest pool workers.
   * Falls back to `getAdminClient()` when omitted (legacy callers, cron).
   */
  supabase?: EnrichmentClient;
}

// =============================================================================
// Public entry point
// =============================================================================

export async function enrichSeoPromptKeywords(input: EnrichmentInput): Promise<EnrichedKeywords> {
  const supabase = input.supabase ?? getAdminClient();
  const mandatoryStrings = extractMandatory(input.userKeywords);
  const queries = buildLookupQueries(input);

  // Fetch mandatory scores and suggested candidates in parallel when possible.
  const [mandatoryWithScores, candidates] = await Promise.all([
    fetchMandatoryWithScores(supabase, mandatoryStrings, input.language, input.contentType),
    queries.length > 0
      ? fetchCandidates(supabase, queries, input.language)
      : Promise.resolve(new Map<string, KeywordSignal>()),
  ]);

  const suggested = rankAndFilter(candidates, input.contentType, mandatoryStrings);

  return {
    mandatory: mandatoryWithScores,
    suggested,
    debug: { sourceQueries: queries, candidateCount: candidates.size },
  };
}

// =============================================================================
// Internals
// =============================================================================

/**
 * Lowercase + dedup the user's picked keywords. The caller's
 * downstream prompt injects them as must-have terms, so keeping
 * them case-stable avoids accidentally double-listing the same word.
 */
function extractMandatory(selection: SeoKeywordSelection | undefined): string[] {
  if (!selection?.keywords?.length) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const kw of selection.keywords) {
    const normalised = kw.toLowerCase().trim();
    if (!normalised || seen.has(normalised)) continue;
    seen.add(normalised);
    out.push(normalised);
  }
  return out;
}

/**
 * Extract meaningful lookup terms from the book's metadata. We want
 * a handful of 3+ letter words that aren't filler, so the ILIKE
 * prefix search finds semantically relevant candidates rather than
 * just any row whose keyword happens to contain "der" or "mit".
 */
function buildLookupQueries(input: EnrichmentInput): string[] {
  const commonWords = input.language === 'de' ? COMMON_WORDS_DE : COMMON_WORDS_EN;
  const collected = new Set<string>();

  const addWords = (value: string | undefined) => {
    if (!value) return;
    for (const raw of value.toLowerCase().split(/[\s,;.:!?()[\]"'—–-]+/)) {
      const word = raw.trim();
      if (word.length < 3 || commonWords.has(word)) continue;
      collected.add(word);
    }
  };

  addWords(input.bookTitle);
  addWords(input.genre);
  addWords(input.audience);

  return [...collected];
}

/**
 * Exact-match lookup for user-picked mandatory keywords. Returns the full
 * signal data needed for the transparency tooltip. Keywords not found in the
 * DB are returned with score 0, confidence 0, and all platform fields null.
 */
async function fetchMandatoryWithScores(
  supabase: EnrichmentClient,
  keywords: string[],
  language: KeywordLanguage,
  contentType: ContentTypeLens
): Promise<MandatoryKeyword[]> {
  if (!keywords.length) return [];
  const { data, error } = await supabase
    .from('seo_keyword_signals')
    .select('*')
    .eq('language', language)
    .in('keyword', keywords);

  const scoreMap = new Map<string, MandatoryKeyword>();
  if (!error && data) {
    for (const row of data as KeywordSignal[]) {
      scoreMap.set(row.keyword, {
        keyword: row.keyword,
        opportunity_score: computeOpportunityScoreV2(row, contentType),
        confidence: computeConfidence(row),
        language,
        source_platforms: getSourcePlatforms(row),
        yt_rank: row.yt_rank,
        spotify_result_count: row.spotify_result_count,
        spotify_top_popularity: row.spotify_top_popularity,
        itunes_book_count: row.itunes_book_count,
        itunes_audiobook_count: row.itunes_audiobook_count,
        itunes_top_popularity: row.itunes_top_popularity,
      });
    }
  }

  const fallback = (kw: string): MandatoryKeyword => ({
    keyword: kw,
    opportunity_score: null,
    confidence: 0,
    language,
    source_platforms: [],
    yt_rank: null,
    spotify_result_count: null,
    spotify_top_popularity: null,
    itunes_book_count: null,
    itunes_audiobook_count: null,
    itunes_top_popularity: null,
  });

  return keywords.map((kw) => scoreMap.get(kw) ?? fallback(kw));
}

/**
 * Fetch prefix-matching candidate rows for each query term, merged
 * into a single `keyword → signal` map. Duplicates across multiple
 * query hits naturally collapse because the map key is the keyword.
 */
async function fetchCandidates(
  supabase: EnrichmentClient,
  queries: string[],
  language: KeywordLanguage
): Promise<Map<string, KeywordSignal>> {
  const results = await Promise.allSettled(
    queries.map((q) =>
      supabase
        .from('seo_keyword_signals')
        .select('*')
        .eq('language', language)
        .ilike('keyword', `%${q}%`)
        .order('fetch_count', { ascending: false })
        .limit(PER_TERM_CANDIDATE_LIMIT)
    )
  );

  const merged = new Map<string, KeywordSignal>();
  for (const result of results) {
    if (result.status !== 'fulfilled') {
      logger.warn('[enrichment] candidate fetch failed for one term', {
        context: 'keyword-intelligence/enrichment',
        metadata: { reason: String(result.reason) },
      });
      continue;
    }
    const { data, error } = result.value;
    if (error || !data) continue;
    for (const row of data as KeywordSignal[]) {
      if (!merged.has(row.keyword)) merged.set(row.keyword, row);
    }
  }
  return merged;
}

function rankAndFilter(
  candidates: Map<string, KeywordSignal>,
  contentType: ContentTypeLens,
  mandatory: string[]
): SuggestedKeyword[] {
  const mandatorySet = new Set(mandatory);

  const scored: SuggestedKeyword[] = [];
  for (const sig of candidates.values()) {
    if (mandatorySet.has(sig.keyword)) continue;
    const score = computeOpportunityScoreV2(sig, contentType);
    const confidence = computeConfidence(sig);
    if (score === null || score < MIN_SCORE || confidence < MIN_CONFIDENCE) continue;
    scored.push({ keyword: sig.keyword, score, confidence });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, SUGGESTED_LIMIT);
}
