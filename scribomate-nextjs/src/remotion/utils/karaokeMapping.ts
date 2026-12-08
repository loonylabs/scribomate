/**
 * Karaoke Timestamp Mapping
 *
 * Converts per-section source-relative word timestamps into absolute
 * timeline timestamps, correctly accounting for the user's audio segment
 * arrangement (cuts, reordering, playback rate changes).
 *
 * Words that fall entirely within cut regions (gaps between segments) are
 * excluded from the output — they have no corresponding audio on the timeline.
 *
 * Used by both VideoDetail (preview player) and TimelineEditorModal (editor
 * player) to build the 'unified-timeline' karaoke config for KaraokeSubtitles.
 */

import type { SectionAudioTrack } from '../types';

export type WordTimestamp = { word: string; start: number; end: number };

/**
 * Map a single source-relative time through a section's audio segments
 * to its absolute timeline position.
 *
 * Returns null when the time falls in a cut region (between segments).
 *
 * Formula: timelinePos = seg.timelineStart + (sourceTime - seg.sourceStart) / seg.playbackRate
 */
function mapSourceTimeToTimeline(
  sourceTime: number,
  segments: SectionAudioTrack['segments']
): number | null {
  for (const seg of segments) {
    if (sourceTime >= seg.sourceStart && sourceTime <= seg.sourceEnd) {
      const rate = seg.playbackRate || 1;
      return seg.timelineStart + (sourceTime - seg.sourceStart) / rate;
    }
  }
  return null;
}

/**
 * Map word timestamps for a single section through its audio segment arrangement.
 *
 * Strategy: use the word's midpoint to determine which segment it belongs to.
 * This avoids split-segment edge cases (words rarely span segment boundaries
 * because boundaries are placed at silence regions).
 *
 * Words whose midpoint falls in a cut region are excluded.
 * Word start/end are mapped independently through the matched segment.
 */
function mapSectionWords(
  words: WordTimestamp[],
  segments: SectionAudioTrack['segments']
): WordTimestamp[] {
  if (segments.length === 0) return [];

  const sorted = [...segments].sort((a, b) => a.sourceStart - b.sourceStart);
  const result: WordTimestamp[] = [];

  for (const word of words) {
    const mid = (word.start + word.end) / 2;

    // Find the segment that contains this word's midpoint
    const seg = sorted.find((s) => mid >= s.sourceStart && mid <= s.sourceEnd);
    if (!seg) continue; // Midpoint is in a cut region → skip word

    const rate = seg.playbackRate || 1;
    const tStart = seg.timelineStart + (word.start - seg.sourceStart) / rate;
    const tEnd = seg.timelineStart + (word.end - seg.sourceStart) / rate;

    result.push({
      word: word.word,
      // Clamp to the segment's timeline boundaries
      start: Math.max(seg.timelineStart, Math.min(tStart, seg.timelineEnd)),
      end: Math.max(seg.timelineStart, Math.min(tEnd, seg.timelineEnd)),
    });
  }

  return result;
}

/**
 * Build a flat absolute-timeline word array for the 'unified-timeline' scene.
 *
 * Iterates sections in track order, maps each section's source-relative word
 * timestamps through its audio segments, and concatenates the results.
 *
 * Returns null when no words could be mapped (nothing to display).
 */
export function buildUnifiedKaraokeTimestamps(
  perSectionWords: Record<string, WordTimestamp[]>,
  sectionAudioTracks: SectionAudioTrack[]
): WordTimestamp[] | null {
  const unified: WordTimestamp[] = [];

  for (const track of sectionAudioTracks) {
    const words = perSectionWords[track.sectionId];
    if (!words || words.length === 0) continue;

    const mapped = mapSectionWords(words, track.segments);
    unified.push(...mapped);
  }

  return unified.length > 0 ? unified : null;
}
