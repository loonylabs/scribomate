/**
 * Content-type lens weights for multi-platform opportunity scoring.
 *
 * Same raw signal data, different interpretation per publishing goal:
 *   - `video`: YouTube dominates because the user publishes videos
 *   - `audio`: Spotify (audiobooks) dominates
 *   - `book`: iTunes (ebooks) dominates
 *
 * The values here are starting heuristics that match the Story kwi02 spec.
 * They can be tuned without touching the ranking algorithm — just
 * edit this file. Every weight row MUST sum to 1.0.
 */

import type { ContentTypeLens } from './types';

export interface LensWeights {
  yt: number;
  spotify: number;
  itunes: number;
}

export const LENS_WEIGHTS: Record<ContentTypeLens, LensWeights> = {
  video: { yt: 0.70, spotify: 0.15, itunes: 0.15 },
  audio: { yt: 0.20, spotify: 0.60, itunes: 0.20 },
  book:  { yt: 0.10, spotify: 0.10, itunes: 0.80 },
};

/**
 * Default lens when none is specified. Matches Story kwi02 default —
 * most Scribomate users publish YouTube videos first.
 */
export const DEFAULT_LENS: ContentTypeLens = 'video';
