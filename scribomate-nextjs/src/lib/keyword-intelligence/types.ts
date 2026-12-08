/**
 * Shared types for the Keyword Intelligence feature (Story kwi01+).
 *
 * Rows in `seo_keyword_signals` are written by the platform adapters and
 * read by ranking/enrichment services. The DB type comes from Supabase
 * codegen; this module layers domain-friendly names + discriminated
 * result shapes on top.
 */

import type { Database } from '@/lib/supabase/database.types';

/** Supported platform sources for keyword signals. */
export type KeywordPlatform = 'youtube' | 'spotify' | 'itunes';

/**
 * Content-type lens used to re-weight opportunity scores.
 *
 * Story kwi01 only defines the enum — the actual weighting per lens is
 * introduced in Story kwi02 (`lensConfig.ts`).
 */
export type ContentTypeLens = 'video' | 'audio' | 'book';

/** Supported languages (ISO 639-1). */
export type KeywordLanguage = 'de' | 'en';

/** Raw DB row shape, aliased for convenience. */
export type KeywordSignal = Database['public']['Tables']['seo_keyword_signals']['Row'];

/** Upsert shape for writing signals back to the DB. */
export type KeywordSignalUpsert = Database['public']['Tables']['seo_keyword_signals']['Insert'];

/**
 * Suggestion returned by a single adapter fetch.
 *
 * Fields are optional per-platform so the same shape can be reused:
 *   - YouTube populates `rank` (autocomplete position).
 *   - Spotify populates `resultCount` + `topPopularity`.
 *   - iTunes populates `itunesBookCount` + `itunesAudiobookCount`
 *     + `topPopularity`. The generic `resultCount` is the sum of both
 *     (convenient when the caller only cares about total). DB persistence
 *     uses the split values.
 */
export interface AdapterSuggestion {
  keyword: string;
  rank?: number;
  resultCount?: number;
  topPopularity?: number;
  /** iTunes-only: ebook entity hit count. */
  itunesBookCount?: number;
  /** iTunes-only: audiobook entity hit count. */
  itunesAudiobookCount?: number;
}

/** Result returned by a `KeywordSourceAdapter.fetchSuggestions` call. */
export interface AdapterFetchResult {
  platform: KeywordPlatform;
  suggestions: AdapterSuggestion[];
}

/**
 * User-facing suggestion with computed opportunity metrics.
 *
 * `opportunity_score` is `null` when no platform had data for this keyword
 * (caller should hide or down-rank these). `confidence` reflects how
 * many platforms contributed (0-100 = 0/3 … 3/3).
 */
export interface KeywordSuggestion {
  keyword: string;
  language: KeywordLanguage;
  opportunity_score: number | null;
  confidence: number;
  source_platforms: KeywordPlatform[];
}
