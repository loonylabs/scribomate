/**
 * POST /api/seo/keywords/meta
 *
 * Batch metadata lookup for a list of already-picked keywords. Used
 * by `SeoKeywordSelector` to populate per-chip tooltips (score,
 * confidence, per-platform raw signals).
 *
 * Pure read-only — no external API calls, no upserts. Runs under the
 * user session (RLS SELECT policy from kwi03 permits it).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, validateBody, handleAPIError } from '@/lib/api';
import { logger } from '@/lib/logging';
import {
  computeOpportunityScoreV2,
  computeConfidence,
  getSourcePlatforms,
} from '@/lib/keyword-intelligence/ranking';
import { keywordMetaSchema } from '@/lib/api/schemas/keyword-intelligence.schema';
import type {
  KeywordLanguage,
  KeywordSignal,
} from '@/lib/keyword-intelligence/types';

export interface KeywordMeta {
  keyword: string;
  language: KeywordLanguage;
  opportunity_score: number | null;
  confidence: number;
  source_platforms: Array<'youtube' | 'spotify' | 'itunes'>;
  // Raw per-platform signals for the tooltip's detail block.
  yt_rank: number | null;
  spotify_result_count: number | null;
  spotify_top_popularity: number | null;
  itunes_book_count: number | null;
  itunes_audiobook_count: number | null;
  itunes_top_popularity: number | null;
}

export async function POST(request: NextRequest) {
  try {
    const { supabase } = await requireAuthWithClient();

    const rawBody = await request.json().catch(() => ({}));
    const validation = validateBody(rawBody, keywordMetaSchema);
    if (!validation.success) return validation.response;
    const { keywords, language, contentType } = validation.data;

    // Normalise to lowercase — the table stores terms lowercased.
    const normalised = Array.from(new Set(keywords.map((k) => k.toLowerCase().trim())));

    const { data, error } = await supabase
      .from('seo_keyword_signals')
      .select('*')
      .in('keyword', normalised)
      .eq('language', language);

    if (error) {
      logger.warn('keyword meta lookup failed', {
        context: 'api/seo/keywords/meta',
        metadata: { error: error.message },
      });
      return NextResponse.json({ meta: [] });
    }

    const byKeyword = new Map<string, KeywordSignal>(
      (data ?? []).map((row) => [row.keyword, row as KeywordSignal])
    );

    // Preserve the caller's input order and include rows for keywords
    // we don't have data for (caller knows they picked them — we just
    // return nulls for the signals).
    const meta: KeywordMeta[] = normalised.map((kw) => {
      const row = byKeyword.get(kw);
      if (!row) {
        return {
          keyword: kw,
          language,
          opportunity_score: null,
          confidence: 0,
          source_platforms: [],
          yt_rank: null,
          spotify_result_count: null,
          spotify_top_popularity: null,
          itunes_book_count: null,
          itunes_audiobook_count: null,
          itunes_top_popularity: null,
        };
      }
      return {
        keyword: row.keyword,
        language: row.language as KeywordLanguage,
        opportunity_score: computeOpportunityScoreV2(row, contentType),
        confidence: computeConfidence(row),
        source_platforms: getSourcePlatforms(row),
        yt_rank: row.yt_rank,
        spotify_result_count: row.spotify_result_count,
        spotify_top_popularity: row.spotify_top_popularity,
        itunes_book_count: row.itunes_book_count,
        itunes_audiobook_count: row.itunes_audiobook_count,
        itunes_top_popularity: row.itunes_top_popularity,
      };
    });

    return NextResponse.json({ meta });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'seo/keywords/meta',
      apiPath: 'POST /api/seo/keywords/meta',
    });
  }
}
