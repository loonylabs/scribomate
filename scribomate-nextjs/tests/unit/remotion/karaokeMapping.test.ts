import { describe, it, expect } from 'vitest';
import { buildUnifiedKaraokeTimestamps } from '@/remotion/utils/karaokeMapping';
import type { SectionAudioTrack } from '@/remotion/types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function seg(
  id: string,
  sectionId: string,
  sourceStart: number,
  sourceEnd: number,
  timelineStart: number,
  timelineEnd: number,
  playbackRate = 1
): SectionAudioTrack['segments'][0] {
  return { id, sourceStart, sourceEnd, timelineStart, timelineEnd, playbackRate };
}

function track(sectionId: string, segments: SectionAudioTrack['segments']): SectionAudioTrack {
  return { sectionId, audioUrl: `https://example.com/${sectionId}.mp3`, segments };
}

function word(w: string, start: number, end: number) {
  return { word: w, start, end };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('buildUnifiedKaraokeTimestamps', () => {
  it('returns null when no words match any section', () => {
    const result = buildUnifiedKaraokeTimestamps(
      { s1: [] },
      [track('s1', [seg('s1-0', 's1', 0, 10, 0, 10)])]
    );
    expect(result).toBeNull();
  });

  it('returns null when perSectionWords is empty', () => {
    const result = buildUnifiedKaraokeTimestamps(
      {},
      [track('s1', [seg('s1-0', 's1', 0, 10, 0, 10)])]
    );
    expect(result).toBeNull();
  });

  it('maps single full-length segment (no cuts, rate=1) with timeline offset', () => {
    // Section 1 audio starts at timeline offset 5s (after some pre-existing content)
    const result = buildUnifiedKaraokeTimestamps(
      { s1: [word('Hello', 1, 1.5), word('world', 2, 2.8)] },
      [track('s1', [seg('s1-0', 's1', 0, 10, 5, 15)])]
    );
    expect(result).toEqual([
      { word: 'Hello', start: 6, end: 6.5 },   // 1+5, 1.5+5
      { word: 'world', start: 7, end: 7.8 },   // 2+5, 2.8+5
    ]);
  });

  it('maps two sections sequentially', () => {
    const result = buildUnifiedKaraokeTimestamps(
      {
        s1: [word('Hi', 0.5, 1)],
        s2: [word('there', 0.2, 0.8)],
      },
      [
        track('s1', [seg('s1-0', 's1', 0, 5, 0, 5)]),
        track('s2', [seg('s2-0', 's2', 0, 5, 5, 10)]),
      ]
    );
    expect(result).toEqual([
      { word: 'Hi',    start: 0.5, end: 1 },    // section 1 at offset 0
      { word: 'there', start: 5.2, end: 5.8 },  // section 2 at offset 5
    ]);
  });

  it('skips words whose midpoint falls in a cut region', () => {
    // Two segments with a 2s cut in the middle (source 3-5 removed)
    // seg1: source 0-3 → timeline 0-3
    // seg2: source 5-10 → timeline 3-8
    const result = buildUnifiedKaraokeTimestamps(
      { s1: [
        word('before', 1, 2),      // midpoint 1.5 → in seg1 ✓
        word('cutword', 3.5, 4.5), // midpoint 4.0 → in cut region ✗
        word('after', 5.5, 6.5),   // midpoint 6.0 → in seg2 ✓
      ]},
      [track('s1', [
        seg('s1-0', 's1', 0, 3,  0, 3),
        seg('s1-1', 's1', 5, 10, 3, 8),
      ])]
    );
    expect(result).toHaveLength(2);
    expect(result![0].word).toBe('before');
    expect(result![1].word).toBe('after');
    // 'cutword' is excluded
  });

  it('applies playback rate correctly', () => {
    // Rate = 2: source 0-10s plays in 5s on timeline (timeline 0-5)
    const result = buildUnifiedKaraokeTimestamps(
      { s1: [word('fast', 2, 4)] },
      [track('s1', [seg('s1-0', 's1', 0, 10, 0, 5, 2)])]
    );
    // tStart = 0 + (2 - 0) / 2 = 1
    // tEnd   = 0 + (4 - 0) / 2 = 2
    expect(result).toEqual([{ word: 'fast', start: 1, end: 2 }]);
  });

  it('clamps word timestamps to segment timeline boundaries', () => {
    // Word starts inside the segment but ends slightly beyond it (Whisper imprecision).
    // Midpoint = (4.0+5.5)/2 = 4.75 → inside segment [0,5] ✓ → word is included
    // tEnd = 10 + 5.5 = 15.5 → clamped to timelineEnd=15
    const result = buildUnifiedKaraokeTimestamps(
      { s1: [word('overflow', 4.0, 5.5)] },
      [track('s1', [seg('s1-0', 's1', 0, 5, 10, 15)])]
    );
    expect(result![0].end).toBe(15);
  });

  it('handles multiple segments per section correctly', () => {
    // User split a 10s section into 2 segments: 0-4s and 6-10s (removed 4-6s silence)
    // Timeline: seg1=0-4, seg2=4-8 (laid back-to-back after cut)
    const result = buildUnifiedKaraokeTimestamps(
      { s1: [
        word('first',  0.5, 1.5),  // in seg1
        word('second', 6.5, 7.5),  // in seg2
      ]},
      [track('s1', [
        seg('s1-0', 's1', 0, 4,  0, 4),
        seg('s1-1', 's1', 6, 10, 4, 8),
      ])]
    );
    expect(result).toEqual([
      { word: 'first',  start: 0.5, end: 1.5 },  // 0 + (0.5-0)/1 = 0.5
      { word: 'second', start: 4.5, end: 5.5 },  // 4 + (6.5-6)/1 = 4.5
    ]);
  });
});
