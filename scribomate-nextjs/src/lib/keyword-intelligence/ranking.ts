/**
 * Opportunity score + confidence calculation for keyword signals.
 *
 * V1 (Story kwi01): single-platform ranking based on YouTube autocomplete
 * position only — still used by the Story 1 `/api/seo/keywords/suggest`
 * route and kept in place so it doesn't silently change behaviour.
 *
 * V2 (Story kwi02): multi-platform with content-type lens + weight
 * redistribution. Exposed as `computeOpportunityScoreV2()`. Story 5
 * will switch the API route over to V2.
 */

import type { ContentTypeLens, KeywordSignal } from './types';
import { LENS_WEIGHTS, type LensWeights } from './lensConfig';

const YT_RANK_MIN_SCORE = 5;   // floor when rank is 20+
const YT_RANK_MAX_SCORE = 100; // ceiling for rank 1
const YT_RANK_STEP = 5;        // score penalty per rank position

/**
 * Compute a 0-100 opportunity score for a keyword based on available
 * signals. In V1 only the YouTube autocomplete rank is considered.
 *
 * Returns `null` when no platform has data — the caller should drop or
 * hide such keywords rather than treating `0` as a low score.
 */
export function computeOpportunityScore(signal: KeywordSignal): number | null {
  if (signal.yt_rank === null || signal.yt_rank === undefined) {
    return null;
  }

  const score = YT_RANK_MAX_SCORE - (signal.yt_rank - 1) * YT_RANK_STEP;
  return Math.max(YT_RANK_MIN_SCORE, Math.min(YT_RANK_MAX_SCORE, score));
}

/**
 * Compute confidence in the opportunity score based on how many
 * platforms contributed data.
 *
 * Returns 0-100:
 *   - 0   → no platform has data
 *   - 33  → 1 of 3 platforms
 *   - 67  → 2 of 3 platforms
 *   - 100 → all 3 platforms
 */
export function computeConfidence(signal: KeywordSignal): number {
  const flags = [
    signal.yt_rank !== null && signal.yt_rank !== undefined,
    signal.spotify_result_count !== null && signal.spotify_result_count !== undefined,
    (signal.itunes_book_count !== null && signal.itunes_book_count !== undefined) ||
      (signal.itunes_audiobook_count !== null && signal.itunes_audiobook_count !== undefined),
  ];

  const available = flags.filter(Boolean).length;
  return Math.round((available / flags.length) * 100);
}

/** Which platforms contributed data to a given signal row. */
export function getSourcePlatforms(signal: KeywordSignal): Array<'youtube' | 'spotify' | 'itunes'> {
  const platforms: Array<'youtube' | 'spotify' | 'itunes'> = [];
  if (signal.yt_rank !== null && signal.yt_rank !== undefined) platforms.push('youtube');
  if (signal.spotify_result_count !== null && signal.spotify_result_count !== undefined) {
    platforms.push('spotify');
  }
  if (
    (signal.itunes_book_count !== null && signal.itunes_book_count !== undefined) ||
    (signal.itunes_audiobook_count !== null && signal.itunes_audiobook_count !== undefined)
  ) {
    platforms.push('itunes');
  }
  return platforms;
}

// =============================================================================
// V2 — Multi-platform ranking with content-type lens (Story kwi02)
// =============================================================================

/**
 * Redistribute platform weights proportionally when some platforms have
 * no data. The remaining weights are scaled so they still sum to 1.0.
 *
 * @example
 * redistributeWeights(
 *   { yt: 0.7, spotify: 0.15, itunes: 0.15 },
 *   { yt: true, spotify: false, itunes: true }
 * )
 * // → { yt: 0.824, spotify: 0, itunes: 0.176 }
 *
 * When no platforms are available, all weights are 0 (caller should
 * check this case and skip the keyword entirely).
 */
export function redistributeWeights(
  base: LensWeights,
  available: { yt: boolean; spotify: boolean; itunes: boolean }
): LensWeights {
  const activeSum =
    (available.yt ? base.yt : 0) +
    (available.spotify ? base.spotify : 0) +
    (available.itunes ? base.itunes : 0);

  if (activeSum === 0) {
    return { yt: 0, spotify: 0, itunes: 0 };
  }

  return {
    yt: available.yt ? base.yt / activeSum : 0,
    spotify: available.spotify ? base.spotify / activeSum : 0,
    itunes: available.itunes ? base.itunes / activeSum : 0,
  };
}

/** Logarithmic scaling for count-based signals → 0-100 score. */
function logScale(count: number): number {
  return Math.min(100, Math.log10(count + 1) * 25);
}

/**
 * V2 opportunity score — combines demand signals from all three
 * platforms weighted per the content-type lens, then applies a
 * competition penalty derived from Spotify/iTunes top-result
 * popularity.
 *
 * Returns 0-100 when at least one platform has data, or `null` when
 * the row is completely empty.
 *
 * Formula:
 *   weightedDemand       = sum(platformDemand × redistributedWeight)
 *   weightedCompetition  = weighted avg of top_popularity for Spotify+iTunes
 *   opportunityScore     = weightedDemand × (1 - competitionPenalty)
 *
 * The competition penalty is softened (divided by 200) so a very
 * competitive result-set doesn't zero the score out — rarely is a
 * keyword both in high demand AND so saturated that we should
 * discourage it entirely.
 */
export function computeOpportunityScoreV2(
  signal: KeywordSignal,
  lens: ContentTypeLens
): number | null {
  const available = {
    yt: signal.yt_rank !== null && signal.yt_rank !== undefined,
    spotify: signal.spotify_result_count !== null && signal.spotify_result_count !== undefined,
    itunes:
      (signal.itunes_book_count !== null && signal.itunes_book_count !== undefined) ||
      (signal.itunes_audiobook_count !== null && signal.itunes_audiobook_count !== undefined),
  };

  if (!available.yt && !available.spotify && !available.itunes) {
    return null;
  }

  const weights = redistributeWeights(LENS_WEIGHTS[lens], available);

  // Per-platform demand scores (0-100).
  const ytDemand = available.yt
    ? Math.max(YT_RANK_MIN_SCORE, YT_RANK_MAX_SCORE - (signal.yt_rank! - 1) * YT_RANK_STEP)
    : 0;

  const spotifyDemand = available.spotify ? logScale(signal.spotify_result_count ?? 0) : 0;

  // iTunes demand picks ebook or audiobook count depending on the lens.
  const itunesCount = lens === 'audio'
    ? (signal.itunes_audiobook_count ?? 0)
    : (signal.itunes_book_count ?? 0);
  const itunesDemand = available.itunes ? logScale(itunesCount) : 0;

  const weightedDemand =
    ytDemand * weights.yt +
    spotifyDemand * weights.spotify +
    itunesDemand * weights.itunes;

  // Competition penalty from Spotify + iTunes popularity scores.
  const competitionWeightSum = weights.spotify + weights.itunes;
  let competitionPenalty = 0;
  if (competitionWeightSum > 0) {
    const spotifyCompetition = signal.spotify_top_popularity ?? 0;
    const itunesCompetition = signal.itunes_top_popularity ?? 0;
    const weightedCompetition =
      (spotifyCompetition * weights.spotify + itunesCompetition * weights.itunes) /
      competitionWeightSum;
    // Scale: a competition of 100 softens the demand by 50% (÷ 200).
    competitionPenalty = weightedCompetition / 200;
  }

  const score = weightedDemand * (1 - competitionPenalty);
  return Math.round(Math.max(0, Math.min(100, score)));
}
