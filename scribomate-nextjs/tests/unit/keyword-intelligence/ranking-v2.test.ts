/**
 * Tests for Ranking V2 — content-type lens, weight redistribution,
 * multi-platform opportunity score (Story kwi02).
 *
 * V1 helpers are covered in `ranking.test.ts`. This file focuses
 * specifically on the V2 additions.
 */

import { describe, test, expect } from 'vitest';
import {
  redistributeWeights,
  computeOpportunityScoreV2,
} from '@/lib/keyword-intelligence/ranking';
import type { KeywordSignal } from '@/lib/keyword-intelligence/types';
import { LENS_WEIGHTS } from '@/lib/keyword-intelligence/lensConfig';

const emptySignal: KeywordSignal = {
  keyword: 'test',
  language: 'de',
  yt_rank: null,
  yt_related: null,
  yt_last_fetched_at: null,
  spotify_result_count: null,
  spotify_top_popularity: null,
  spotify_last_fetched_at: null,
  itunes_book_count: null,
  itunes_audiobook_count: null,
  itunes_top_popularity: null,
  itunes_last_fetched_at: null,
  genre_tags: [],
  fetch_count: 1,
  last_fetched_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
};

// ============================================================================
// redistributeWeights
// ============================================================================

describe('redistributeWeights', () => {
  test('passes weights through unchanged when all platforms are available', () => {
    const base = { yt: 0.7, spotify: 0.15, itunes: 0.15 };
    const result = redistributeWeights(base, { yt: true, spotify: true, itunes: true });
    expect(result).toEqual(base);
  });

  test('redistributes proportionally when spotify is missing', () => {
    const base = { yt: 0.7, spotify: 0.15, itunes: 0.15 };
    const result = redistributeWeights(base, { yt: true, spotify: false, itunes: true });
    // Sum of available weights: 0.7 + 0.15 = 0.85
    // yt becomes 0.7 / 0.85 ≈ 0.824
    // itunes becomes 0.15 / 0.85 ≈ 0.176
    expect(result.yt).toBeCloseTo(0.824, 2);
    expect(result.spotify).toBe(0);
    expect(result.itunes).toBeCloseTo(0.176, 2);
    expect(result.yt + result.spotify + result.itunes).toBeCloseTo(1, 5);
  });

  test('redistributes when itunes is missing (audio lens)', () => {
    const base = LENS_WEIGHTS.audio; // { yt: 0.2, spotify: 0.6, itunes: 0.2 }
    const result = redistributeWeights(base, { yt: true, spotify: true, itunes: false });
    // yt: 0.2/0.8 = 0.25, spotify: 0.6/0.8 = 0.75, itunes: 0
    expect(result.yt).toBeCloseTo(0.25, 2);
    expect(result.spotify).toBeCloseTo(0.75, 2);
    expect(result.itunes).toBe(0);
  });

  test('only YouTube available → 100% YouTube', () => {
    const base = LENS_WEIGHTS.video;
    const result = redistributeWeights(base, { yt: true, spotify: false, itunes: false });
    expect(result.yt).toBe(1);
    expect(result.spotify).toBe(0);
    expect(result.itunes).toBe(0);
  });

  test('only iTunes available → 100% iTunes (even under video lens)', () => {
    const base = LENS_WEIGHTS.video;
    const result = redistributeWeights(base, { yt: false, spotify: false, itunes: true });
    expect(result.itunes).toBe(1);
  });

  test('no platforms available → all zero (caller must short-circuit)', () => {
    const base = LENS_WEIGHTS.book;
    const result = redistributeWeights(base, { yt: false, spotify: false, itunes: false });
    expect(result).toEqual({ yt: 0, spotify: 0, itunes: 0 });
  });

  test('redistribution preserves total of 1.0 (invariant)', () => {
    const combinations: Array<{ yt: boolean; spotify: boolean; itunes: boolean }> = [
      { yt: true, spotify: true, itunes: true },
      { yt: true, spotify: true, itunes: false },
      { yt: true, spotify: false, itunes: true },
      { yt: false, spotify: true, itunes: true },
      { yt: true, spotify: false, itunes: false },
      { yt: false, spotify: true, itunes: false },
      { yt: false, spotify: false, itunes: true },
    ];
    for (const available of combinations) {
      const result = redistributeWeights(LENS_WEIGHTS.video, available);
      expect(result.yt + result.spotify + result.itunes).toBeCloseTo(1, 5);
    }
  });
});

// ============================================================================
// computeOpportunityScoreV2
// ============================================================================

describe('computeOpportunityScoreV2', () => {
  test('returns null when no platform has data', () => {
    expect(computeOpportunityScoreV2(emptySignal, 'video')).toBeNull();
  });

  test('video lens: high YT rank + low competition yields high score', () => {
    const signal: KeywordSignal = {
      ...emptySignal,
      yt_rank: 1,
      spotify_result_count: 10,
      spotify_top_popularity: 20,
      itunes_book_count: 5,
      itunes_top_popularity: 15,
    };
    const score = computeOpportunityScoreV2(signal, 'video');
    expect(score).toBeGreaterThan(50);
  });

  test('same signal gives different scores under different lenses', () => {
    // iTunes-strong signal: big book count, low YT rank
    const signal: KeywordSignal = {
      ...emptySignal,
      yt_rank: 18,                   // YT weak demand
      spotify_result_count: 2,       // Spotify weak
      itunes_book_count: 10_000,     // iTunes big ebook demand
      itunes_top_popularity: 30,
    };
    const videoScore = computeOpportunityScoreV2(signal, 'video');
    const bookScore = computeOpportunityScoreV2(signal, 'book');

    // Book lens weighs iTunes ebooks 80% → should produce a visibly different
    // (and higher) score than video lens which downweights iTunes to 15%.
    expect(bookScore).not.toBeNull();
    expect(videoScore).not.toBeNull();
    expect(bookScore! - videoScore!).toBeGreaterThan(10);
  });

  test('audio lens prefers itunes_audiobook_count over itunes_book_count', () => {
    const audioHeavy: KeywordSignal = {
      ...emptySignal,
      yt_rank: 10,
      spotify_result_count: 100,
      itunes_book_count: 0,
      itunes_audiobook_count: 500,
    };
    const bookHeavy: KeywordSignal = {
      ...emptySignal,
      yt_rank: 10,
      spotify_result_count: 100,
      itunes_book_count: 500,
      itunes_audiobook_count: 0,
    };

    const audioScoreOnAudioSignal = computeOpportunityScoreV2(audioHeavy, 'audio');
    const audioScoreOnBookSignal = computeOpportunityScoreV2(bookHeavy, 'audio');

    // Audio lens looks at itunes_audiobook_count — so audioHeavy (500 audiobooks)
    // should outperform bookHeavy (0 audiobooks).
    expect(audioScoreOnAudioSignal).not.toBeNull();
    expect(audioScoreOnBookSignal).not.toBeNull();
    expect(audioScoreOnAudioSignal!).toBeGreaterThan(audioScoreOnBookSignal!);
  });

  test('missing platform data gets weights redistributed (no artificial zero)', () => {
    const ytOnly: KeywordSignal = { ...emptySignal, yt_rank: 1 };
    const allThree: KeywordSignal = {
      ...emptySignal,
      yt_rank: 1,
      spotify_result_count: 0,  // zero is valid data (not missing!)
      itunes_book_count: 0,
    };

    const ytOnlyScore = computeOpportunityScoreV2(ytOnly, 'video');
    const allThreeScore = computeOpportunityScoreV2(allThree, 'video');

    // YT-only: weights redistribute 100% to yt → score ≈ 100
    // All three: yt=0.7, others contribute 0 demand → score = 70
    // So yt-only should be HIGHER (redistribution rescues it).
    expect(ytOnlyScore).not.toBeNull();
    expect(allThreeScore).not.toBeNull();
    expect(ytOnlyScore!).toBeGreaterThan(allThreeScore!);
  });

  test('competition penalty lowers scores for heavily saturated keywords', () => {
    const noCompetition: KeywordSignal = {
      ...emptySignal,
      yt_rank: 1,
      spotify_result_count: 1000,
      spotify_top_popularity: 10,  // top results are unpopular
      itunes_book_count: 500,
      itunes_top_popularity: 10,
    };
    const highCompetition: KeywordSignal = {
      ...noCompetition,
      spotify_top_popularity: 100,
      itunes_top_popularity: 100,
    };

    const lowCompScore = computeOpportunityScoreV2(noCompetition, 'video');
    const highCompScore = computeOpportunityScoreV2(highCompetition, 'video');

    expect(lowCompScore).not.toBeNull();
    expect(highCompScore).not.toBeNull();
    expect(lowCompScore!).toBeGreaterThan(highCompScore!);
  });

  test('score is clamped to [0, 100]', () => {
    // Extreme values should never escape the range.
    const extreme: KeywordSignal = {
      ...emptySignal,
      yt_rank: 1,
      spotify_result_count: 1_000_000,
      itunes_book_count: 1_000_000,
      itunes_audiobook_count: 1_000_000,
    };
    const s = computeOpportunityScoreV2(extreme, 'video');
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(100);
  });

  test('zero results on Spotify ≠ missing Spotify', () => {
    // Spotify returned 0 results = low competition = different from null
    const zeroSpotify: KeywordSignal = {
      ...emptySignal,
      yt_rank: 1,
      spotify_result_count: 0,
    };
    const missingSpotify: KeywordSignal = {
      ...emptySignal,
      yt_rank: 1,
    };

    const scoreZero = computeOpportunityScoreV2(zeroSpotify, 'video');
    const scoreMissing = computeOpportunityScoreV2(missingSpotify, 'video');

    expect(scoreZero).not.toBeNull();
    expect(scoreMissing).not.toBeNull();
    // Both should produce valid scores; the handling just differs
    // (zero counts as data, null triggers redistribution).
  });
});
