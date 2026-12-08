/**
 * GET /api/seo/keywords/lookup
 *
 * Read-only lookup over the already-populated `seo_keyword_signals`
 * table. Used by the PlotFormDialog autocomplete dropdown (Story kwi03)
 * for the DB-first branch of its hybrid lookup — the client falls back
 * to the POST /suggest endpoint when this returns fewer than 5 hits.
 *
 * No writes, no external API calls. Runs under the authenticated user
 * session (RLS SELECT policy enables it — see migration
 * 20260422140000_kwi03_seo_keyword_signals_rls.sql).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import {
  computeOpportunityScoreV2,
  computeConfidence,
  getSourcePlatforms,
} from '@/lib/keyword-intelligence/ranking';
import { keywordLookupSchema } from '@/lib/api/schemas/keyword-intelligence.schema';
import type {
  KeywordLanguage,
  KeywordSignal,
  KeywordSuggestion,
} from '@/lib/keyword-intelligence/types';

const DEFAULT_LIMIT = 15;

export async function GET(request: NextRequest) {
  try {
    const { supabase } = await requireAuthWithClient();

    // Use `new URL(request.url)` (not request.nextUrl) so the handler
    // works in both Next.js runtime and in tests that pass a plain
    // `Request` object.
    const sp = new URL(request.url).searchParams;
    const parsed = keywordLookupSchema.safeParse({
      q: sp.get('q'),
      language: sp.get('language'),
      contentType: sp.get('contentType') ?? undefined,
    });

    if (!parsed.success) {
      // Fail soft — autocomplete callers should never see 4xx noise for
      // normal typing. Return an empty list instead.
      return NextResponse.json({ suggestions: [] });
    }

    const { q, language, contentType } = parsed.data;

    // Prefix + substring match. `fetch_count` is a rough popularity
    // proxy: keywords that have been queried more often bubble up first.
    const { data, error } = await supabase
      .from('seo_keyword_signals')
      .select('*')
      .eq('language', language)
      .ilike('keyword', `%${q}%`)
      .order('fetch_count', { ascending: false })
      .limit(DEFAULT_LIMIT);

    if (error) {
      // Still fail soft — the UI degrades to the live /suggest path.
      return NextResponse.json({ suggestions: [] });
    }

    const suggestions: KeywordSuggestion[] = (data ?? []).map((sig: KeywordSignal) => ({
      keyword: sig.keyword,
      language: sig.language as KeywordLanguage,
      opportunity_score: computeOpportunityScoreV2(sig, contentType),
      confidence: computeConfidence(sig),
      source_platforms: getSourcePlatforms(sig),
    }));

    return NextResponse.json({ suggestions });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'seo/keywords/lookup',
      apiPath: 'GET /api/seo/keywords/lookup',
    });
  }
}
