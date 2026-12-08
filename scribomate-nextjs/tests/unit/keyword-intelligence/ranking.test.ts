/**
 * Tests for the V1 ranking helpers (Story kwi01).
 *
 * Story kwi02 will extend these with the content-type lens + weight
 * redistribution logic.
 */

import { describe, test, expect } from 'vitest';
import {
  computeOpportunityScore,
  computeConfidence,
  getSourcePlatforms,
} from '@/lib/keyword-intelligence/ranking';
import type { KeywordSignal } from '@/lib/keyword-intelligence/types';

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

describe('computeOpportunityScore', () => {
  test('rank 1 yields 100', () => {
    expect(computeOpportunityScore({ ...emptySignal, yt_rank: 1 })).toBe(100);
  });

  test('rank 2 yields 95', () => {
    expect(computeOpportunityScore({ ...emptySignal, yt_rank: 2 })).toBe(95);
  });

  test('rank 20 yields floor of 5', () => {
    expect(computeOpportunityScore({ ...emptySignal, yt_rank: 20 })).toBe(5);
  });

  test('rank beyond 20 is clamped to floor', () => {
    expect(computeOpportunityScore({ ...emptySignal, yt_rank: 50 })).toBe(5);
  });

  test('returns null when yt_rank is missing', () => {
    expect(computeOpportunityScore(emptySignal)).toBeNull();
  });
});

describe('computeConfidence', () => {
  test('returns 0 when no platform has data', () => {
    expect(computeConfidence(emptySignal)).toBe(0);
  });

  test('returns 33 with YouTube only', () => {
    expect(computeConfidence({ ...emptySignal, yt_rank: 3 })).toBe(33);
  });

  test('returns 67 with YouTube + Spotify', () => {
    expect(
      computeConfidence({ ...emptySignal, yt_rank: 3, spotify_result_count: 42 })
    ).toBe(67);
  });

  test('returns 100 with all three platforms', () => {
    expect(
      computeConfidence({
        ...emptySignal,
        yt_rank: 3,
        spotify_result_count: 42,
        itunes_book_count: 10,
      })
    ).toBe(100);
  });

  test('counts iTunes as present when only audiobook_count is set', () => {
    expect(
      computeConfidence({ ...emptySignal, itunes_audiobook_count: 5 })
    ).toBe(33);
  });
});

describe('getSourcePlatforms', () => {
  test('returns empty list for signal with no data', () => {
    expect(getSourcePlatforms(emptySignal)).toEqual([]);
  });

  test('returns youtube when yt_rank present', () => {
    expect(getSourcePlatforms({ ...emptySignal, yt_rank: 1 })).toEqual(['youtube']);
  });

  test('returns all three platforms in deterministic order', () => {
    expect(
      getSourcePlatforms({
        ...emptySignal,
        yt_rank: 1,
        spotify_result_count: 1,
        itunes_book_count: 1,
      })
    ).toEqual(['youtube', 'spotify', 'itunes']);
  });
});
