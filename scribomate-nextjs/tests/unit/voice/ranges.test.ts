import { describe, it, expect } from 'vitest';
import {
  assignmentsToRanges,
  rangesToAssignments,
  computeCoverage,
  addOrReplaceRange,
  removeRange,
  updateRange,
  resizeRangeBoundary,
  getSpeakerColor,
  prependTagsToText,
  formatTurnForMiddleware,
  estimateBillingCharacters,
  findTurnOffsets,
  ensureNarratorSpeaker,
  VOICE_COLORS,
} from '@/lib/voice/ranges';
import type { VoiceAssignmentsV2, VoiceRange, VoiceResolutionSource } from '@/lib/voice/types';

const NARRATOR_STYLE = 'Ruhiger, warmer Erzähler.';
const HEATED_STYLE = 'Ein hitziger Streit, die Stimmen werden lauter.';

// ---------------------------------------------------------------------------
// ensureNarratorSpeaker — implicit-Narrator coverage (regression for the
// UNKNOWN_SPEAKER bug AND the phantom-3rd-speaker over-fix).
// ---------------------------------------------------------------------------

function mkAssignments(
  speakers: Array<{ speaker: string; voice: string; source?: VoiceResolutionSource }>,
  turnSpeakers: string[],
): VoiceAssignmentsV2 {
  return {
    version: 2,
    contentHash: 'h',
    updatedAt: '2026-01-01T00:00:00.000Z',
    speakers: speakers.map((s) => ({ speaker: s.speaker, voice: s.voice, source: s.source ?? 'adhoc' })),
    segments: [{ id: 'seg0', turns: turnSpeakers.map((sp, i) => ({ id: `t${i}`, speaker: sp, text: `${sp} spricht.` })) }],
  };
}

describe('ensureNarratorSpeaker', () => {
  const NARRATOR_VOICE = { voice: 'narr-voice-id', source: 'narrator' as VoiceResolutionSource };

  it('adds the Narrator when segments use it but it is missing from speakers', async () => {
    let calls = 0;
    const a = mkAssignments([{ speaker: 'Marit', voice: 'v1' }], ['Marit', 'Narrator']);
    const out = await ensureNarratorSpeaker(a, async () => {
      calls += 1;
      return NARRATOR_VOICE;
    });
    expect(calls).toBe(1);
    const narrator = out.speakers.find((s) => s.speaker === 'Narrator');
    expect(narrator).toBeDefined();
    expect(narrator?.voice).toBe('narr-voice-id');
    expect(narrator?.source).toBe('narrator');
  });

  it('does NOT add (and does NOT resolve) the Narrator when no segment uses it', async () => {
    let calls = 0;
    const a = mkAssignments(
      [{ speaker: 'Marit', voice: 'v1' }, { speaker: 'Koki', voice: 'v2' }],
      ['Marit', 'Koki'],
    );
    const out = await ensureNarratorSpeaker(a, async () => {
      calls += 1;
      return NARRATOR_VOICE;
    });
    expect(calls).toBe(0); // lazy resolver never invoked → no DB work
    expect(out).toBe(a); // unchanged reference
    expect(out.speakers.map((s) => s.speaker)).toEqual(['Marit', 'Koki']);
  });

  it('is a no-op when the Narrator is already in speakers', async () => {
    let calls = 0;
    const a = mkAssignments(
      [{ speaker: 'Narrator', voice: 'v1', source: 'narrator' }, { speaker: 'Marit', voice: 'v2' }],
      ['Marit', 'Narrator'],
    );
    const out = await ensureNarratorSpeaker(a, async () => {
      calls += 1;
      return NARRATOR_VOICE;
    });
    expect(calls).toBe(0);
    expect(out.speakers).toHaveLength(2);
  });

  it('matches the Narrator case-insensitively in turns', async () => {
    let calls = 0;
    const a = mkAssignments([{ speaker: 'Marit', voice: 'v1' }], ['Marit', 'narrator']);
    const out = await ensureNarratorSpeaker(a, async () => {
      calls += 1;
      return NARRATOR_VOICE;
    });
    expect(calls).toBe(1);
    expect(out.speakers.some((s) => s.speaker === 'Narrator')).toBe(true);
  });
});

describe('computeCoverage', () => {
  it('reports 100% for a fully covered text', () => {
    const c = computeCoverage(
      [{ id: 'r1', startOffset: 0, endOffset: 20, speaker: 'N' }],
      20,
    );
    expect(c.coverage).toBe(1);
    expect(c.gaps).toHaveLength(0);
  });

  it('reports gaps correctly', () => {
    const c = computeCoverage(
      [
        { id: 'r1', startOffset: 0, endOffset: 10, speaker: 'N' },
        { id: 'r2', startOffset: 15, endOffset: 20, speaker: 'A' },
      ],
      30,
    );
    expect(c.gaps).toHaveLength(2);
    expect(c.gaps[0]).toEqual({ startOffset: 10, endOffset: 15 });
    expect(c.gaps[1]).toEqual({ startOffset: 20, endOffset: 30 });
    expect(c.coverage).toBeCloseTo(15 / 30);
  });

  it('handles empty ranges', () => {
    const c = computeCoverage([], 100);
    expect(c.coverage).toBe(0);
    expect(c.gaps).toHaveLength(1);
    expect(c.gaps[0]).toEqual({ startOffset: 0, endOffset: 100 });
  });
});

describe('addOrReplaceRange', () => {
  it('appends non-overlapping range', () => {
    const existing: VoiceRange[] = [
      { id: 'a', startOffset: 0, endOffset: 10, speaker: 'N' },
    ];
    const result = addOrReplaceRange(existing, {
      startOffset: 20, endOffset: 30, speaker: 'A',
    });
    expect(result).toHaveLength(2);
  });

  it('drops a fully-swallowed existing range', () => {
    const existing: VoiceRange[] = [
      { id: 'a', startOffset: 5, endOffset: 10, speaker: 'N' },
    ];
    const result = addOrReplaceRange(existing, {
      startOffset: 0, endOffset: 20, speaker: 'B',
    });
    expect(result).toHaveLength(1);
    expect(result[0].speaker).toBe('B');
  });

  it('splits an existing range when the new one falls inside it', () => {
    const existing: VoiceRange[] = [
      { id: 'a', startOffset: 0, endOffset: 20, speaker: 'N' },
    ];
    const result = addOrReplaceRange(existing, {
      startOffset: 5, endOffset: 10, speaker: 'A',
    });
    expect(result).toHaveLength(3);
    expect(result[0].endOffset).toBe(5);
    expect(result[1].startOffset).toBe(5);
    expect(result[1].endOffset).toBe(10);
    expect(result[1].speaker).toBe('A');
    expect(result[2].startOffset).toBe(10);
  });

  it('truncates an existing range that overlaps the left side', () => {
    const existing: VoiceRange[] = [
      { id: 'a', startOffset: 0, endOffset: 10, speaker: 'N' },
    ];
    const result = addOrReplaceRange(existing, {
      startOffset: 5, endOffset: 15, speaker: 'B',
    });
    expect(result).toHaveLength(2);
    expect(result[0].endOffset).toBe(5);
    expect(result[1].startOffset).toBe(5);
  });
});

describe('removeRange / updateRange', () => {
  it('removes by id', () => {
    const existing: VoiceRange[] = [
      { id: 'a', startOffset: 0, endOffset: 10, speaker: 'N' },
      { id: 'b', startOffset: 10, endOffset: 20, speaker: 'A' },
    ];
    expect(removeRange(existing, 'a')).toHaveLength(1);
  });

  it('updates by id', () => {
    const existing: VoiceRange[] = [
      { id: 'a', startOffset: 0, endOffset: 10, speaker: 'N' },
    ];
    const result = updateRange(existing, 'a', { speaker: 'X' });
    expect(result[0].speaker).toBe('X');
  });
});

describe('resizeRangeBoundary', () => {
  const TEXT_LEN = 30;

  const threeRanges = (): VoiceRange[] => [
    { id: 'a', startOffset: 0, endOffset: 10, speaker: 'N' },
    { id: 'b', startOffset: 10, endOffset: 20, speaker: 'A' },
    { id: 'c', startOffset: 20, endOffset: 30, speaker: 'N' },
  ];

  it('moves the right edge, shrinking the right neighbor', () => {
    const result = resizeRangeBoundary(threeRanges(), 'b', 'right', 25, TEXT_LEN);
    expect(result).toHaveLength(3);
    expect(result.find((r) => r.id === 'b')!.endOffset).toBe(25);
    expect(result.find((r) => r.id === 'c')!.startOffset).toBe(25);
    expect(result.find((r) => r.id === 'c')!.endOffset).toBe(30);
  });

  it('moves the left edge, shrinking the left neighbor', () => {
    const result = resizeRangeBoundary(threeRanges(), 'b', 'left', 5, TEXT_LEN);
    expect(result.find((r) => r.id === 'a')!.endOffset).toBe(5);
    expect(result.find((r) => r.id === 'b')!.startOffset).toBe(5);
  });

  it('removes a neighbor that gets collapsed to zero-length (right)', () => {
    const result = resizeRangeBoundary(threeRanges(), 'b', 'right', 30, TEXT_LEN);
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.id)).toEqual(['a', 'b']);
    expect(result.find((r) => r.id === 'b')!.endOffset).toBe(30);
  });

  it('removes a neighbor that gets collapsed to zero-length (left)', () => {
    const result = resizeRangeBoundary(threeRanges(), 'b', 'left', 0, TEXT_LEN);
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.id)).toEqual(['b', 'c']);
    expect(result.find((r) => r.id === 'b')!.startOffset).toBe(0);
  });

  it('clamps to prevent crossing the range\'s own opposite edge', () => {
    const result = resizeRangeBoundary(threeRanges(), 'b', 'right', 10, TEXT_LEN);
    // Cannot shrink range 'b' below 1 char — endOffset clamped to startOffset + 1.
    expect(result.find((r) => r.id === 'b')!.endOffset).toBe(11);
    expect(result.find((r) => r.id === 'c')!.startOffset).toBe(11);
  });

  it('clamps to prevent crossing neighbor\'s opposite edge (right)', () => {
    const result = resizeRangeBoundary(threeRanges(), 'b', 'right', 999, TEXT_LEN);
    // Cannot push past neighbor's endOffset (30).
    expect(result.find((r) => r.id === 'b')!.endOffset).toBe(30);
    // Neighbor 'c' gets collapsed and removed.
    expect(result.find((r) => r.id === 'c')).toBeUndefined();
  });

  it('keeps coverage gap-free after resize', () => {
    const result = resizeRangeBoundary(threeRanges(), 'b', 'right', 17, TEXT_LEN);
    // Still 3 ranges, touching: 0-10, 10-17, 17-30.
    const sorted = [...result].sort((a, b) => a.startOffset - b.startOffset);
    for (let i = 0; i < sorted.length - 1; i += 1) {
      expect(sorted[i].endOffset).toBe(sorted[i + 1].startOffset);
    }
    expect(sorted[sorted.length - 1].endOffset).toBe(TEXT_LEN);
  });

  it('returns the input unchanged when rangeId is unknown', () => {
    const input = threeRanges();
    const result = resizeRangeBoundary(input, 'zzz', 'right', 15, TEXT_LEN);
    expect(result).toBe(input);
  });

  it('returns the input unchanged on no-op moves', () => {
    const input = threeRanges();
    const result = resizeRangeBoundary(input, 'b', 'right', 20, TEXT_LEN);
    expect(result).toBe(input);
  });

  it('handles edge ranges — no left neighbor for the first range', () => {
    const result = resizeRangeBoundary(threeRanges(), 'a', 'left', 3, TEXT_LEN);
    expect(result.find((r) => r.id === 'a')!.startOffset).toBe(3);
    // Coverage loses the 0-3 prefix (gap at start) — that's allowed; the caller
    // can fill it via addOrReplaceRange if desired. Resize doesn't invent ranges.
  });

  it('handles edge ranges — no right neighbor for the last range', () => {
    const result = resizeRangeBoundary(threeRanges(), 'c', 'right', 27, TEXT_LEN);
    expect(result.find((r) => r.id === 'c')!.endOffset).toBe(27);
  });
});

describe('rangesToAssignments — serialization + auto-split', () => {
  const text = 'Es war ein Nachmittag. "Hallo!" "Hi!" "Hey!"';

  it('fills gaps with the narrator speaker', () => {
    const ranges: VoiceRange[] = [
      { id: 'r1', startOffset: 23, endOffset: 31, speaker: 'Alice' },
    ];
    const a = rangesToAssignments({
      ranges, text,
      speakers: [
        { speaker: 'Narrator', voice: 'Charon' },
        { speaker: 'Alice', voice: 'Aoede' },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    // Should have 3 turns: narrator-before, alice, narrator-after
    const allTurns = a.segments.flatMap((s) => s.turns);
    expect(allTurns.length).toBe(3);
    expect(allTurns[0].speaker).toBe('Narrator');
    expect(allTurns[1].speaker).toBe('Alice');
    expect(allTurns[2].speaker).toBe('Narrator');
  });

  it('narrator-isolation: Narrator never shares a segment with a character', () => {
    // Canonical test-script pattern: Narrator always solo, multi-voice
    // segments are exactly 2 dialog characters. Mixing Narrator + Character
    // in one segment breaks Gemini's voice handoff.
    const text2 = 'Narr prose. Char1 speaks. More narr. Char1 again.';
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 0, endOffset: 11,  speaker: 'Narrator' },
        { id: 'r2', startOffset: 12, endOffset: 24, speaker: 'Char1' },
        { id: 'r3', startOffset: 25, endOffset: 35, speaker: 'Narrator' },
        { id: 'r4', startOffset: 36, endOffset: 48, speaker: 'Char1' },
      ],
      text: text2,
      speakers: [
        { speaker: 'Narrator', voice: 'Charon' },
        { speaker: 'Char1', voice: 'Aoede' },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    // Core invariant: every segment is either solo-Narrator or all-non-Narrator
    for (const seg of a.segments) {
      const distinct = new Set(seg.turns.map((t) => t.speaker));
      const hasNarrator = distinct.has('Narrator');
      const hasNonNarrator = Array.from(distinct).some((s) => s !== 'Narrator');
      expect(hasNarrator && hasNonNarrator).toBe(false);
    }
    // Alternating pattern produces ≥4 segments
    expect(a.segments.length).toBeGreaterThanOrEqual(4);
  });

  it('preserves per-range stylePromptOverride verbatim (trusts parser for speaker-appropriateness)', () => {
    // Speaker-appropriate direction is now the LLM parser's responsibility
    // (dialog-parser.usecase.ts writes per-segment prompts that match each
    // segment's actual speakers). The serializer must NOT blanket-override
    // single-speaker segments back to the section default — doing so clobbers
    // legitimate per-character direction (e.g. applying a narrator prompt to
    // a character-only segment — a previously observed bug).
    const text2 = 'Alice short. Narrator cue. Alice again.';
    const ALICE_STYLE = 'Lies den folgenden Satz als Alice, zögerlich und leise:';
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 0,  endOffset: 12, speaker: 'Alice',
          stylePromptOverride: ALICE_STYLE },
        { id: 'r2', startOffset: 13, endOffset: 26, speaker: 'Narrator' },
        { id: 'r3', startOffset: 27, endOffset: 39, speaker: 'Alice',
          stylePromptOverride: ALICE_STYLE },
      ],
      text: text2,
      speakers: [
        { speaker: 'Narrator', voice: 'Charon' },
        { speaker: 'Alice', voice: 'Aoede' },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    const aliceSegments = a.segments.filter((s) => s.turns.every((t) => t.speaker === 'Alice'));
    const narratorSegments = a.segments.filter((s) => s.turns.every((t) => t.speaker === 'Narrator'));
    expect(aliceSegments.length).toBeGreaterThan(0);
    expect(narratorSegments.length).toBeGreaterThan(0);
    // Alice segments keep the Alice-appropriate override
    for (const seg of aliceSegments) {
      expect(seg.stylePrompt).toBe(ALICE_STYLE);
    }
    // Narrator segments get the section default (no override on r2)
    for (const seg of narratorSegments) {
      expect(seg.stylePrompt).toBe(NARRATOR_STYLE);
    }
  });

  it('allows 2 dialog characters in the same segment (without Narrator)', () => {
    const text2 = 'Alice line. Bob reply. Alice again. Bob again.';
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 0,  endOffset: 11, speaker: 'Alice' },
        { id: 'r2', startOffset: 12, endOffset: 22, speaker: 'Bob'   },
        { id: 'r3', startOffset: 23, endOffset: 35, speaker: 'Alice' },
        { id: 'r4', startOffset: 36, endOffset: 46, speaker: 'Bob'   },
      ],
      text: text2,
      speakers: [
        { speaker: 'Narrator', voice: 'Charon' },
        { speaker: 'Alice', voice: 'Aoede' },
        { speaker: 'Bob',   voice: 'Puck'  },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    // All 4 turns in ONE segment (2 speakers, no narrator mixed in)
    expect(a.segments.length).toBe(1);
    const distinct = new Set(a.segments[0].turns.map((t) => t.speaker));
    expect(distinct.size).toBe(2);
    expect(distinct.has('Narrator')).toBe(false);
  });

  it('auto-splits when a segment would have 3 distinct speakers', () => {
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 23, endOffset: 31, speaker: 'Alice' },
        { id: 'r2', startOffset: 32, endOffset: 37, speaker: 'Bob' },
        { id: 'r3', startOffset: 38, endOffset: 43, speaker: 'Carol' },
      ],
      text,
      speakers: [
        { speaker: 'Narrator', voice: 'Charon' },
        { speaker: 'Alice', voice: 'Aoede' },
        { speaker: 'Bob', voice: 'Puck' },
        { speaker: 'Carol', voice: 'Kore' },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    // Each segment must have ≤2 distinct speakers
    for (const seg of a.segments) {
      const distinct = new Set(seg.turns.map((t) => t.speaker));
      expect(distinct.size).toBeLessThanOrEqual(2);
    }
  });

  it('opens a new segment when style override changes (multi-speaker)', () => {
    // Style override boundary forces a new segment regardless of speaker
    // count — the serializer preserves per-range stylePromptOverride verbatim
    // (speaker-appropriateness is the LLM parser's responsibility).
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 0,  endOffset: 10, speaker: 'Alice' },
        { id: 'r2', startOffset: 10, endOffset: 20, speaker: 'Bob' },
        { id: 'r3', startOffset: 20, endOffset: 30, speaker: 'Alice',
          stylePromptOverride: HEATED_STYLE },
        { id: 'r4', startOffset: 30, endOffset: 40, speaker: 'Bob',
          stylePromptOverride: HEATED_STYLE },
      ],
      text: 'x'.repeat(40),
      speakers: [
        { speaker: 'Alice', voice: 'Aoede' },
        { speaker: 'Bob',   voice: 'Puck'  },
        { speaker: 'Narrator', voice: 'Charon' },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    const styles = a.segments.map((s) => s.stylePrompt);
    const uniqueStyles = new Set(styles);
    expect(uniqueStyles.size).toBeGreaterThanOrEqual(2);
  });

  it('merges whitespace-only gaps into the previous range instead of emitting empty narrator turns', () => {
    // Simulates the "\n\n" paragraph-break case between two speakers
    const textWithBreaks = 'Hallo!\n\n"Hi!"';
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 0, endOffset: 6, speaker: 'Alice' },
        // gap 6..8 is "\n\n" — pure whitespace, should merge into r1
        { id: 'r2', startOffset: 8, endOffset: textWithBreaks.length, speaker: 'Bob' },
      ],
      text: textWithBreaks,
      speakers: [
        { speaker: 'Alice', voice: 'Aoede' },
        { speaker: 'Bob', voice: 'Puck' },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    // No narrator filler turn should exist
    const allTurns = a.segments.flatMap((s) => s.turns);
    const narratorTurns = allTurns.filter((t) => t.speaker === 'Narrator');
    expect(narratorTurns).toHaveLength(0);
    // No turn should be whitespace-only
    for (const t of allTurns) {
      expect(t.text.trim().length).toBeGreaterThan(0);
    }
  });

  it('drops trailing whitespace by extending the last range', () => {
    const text = 'Alice speaks.\n\n\n';
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 0, endOffset: 13, speaker: 'Alice' },
      ],
      text,
      speakers: [{ speaker: 'Alice', voice: 'Aoede' }, { speaker: 'Narrator', voice: 'Charon' }],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    const allTurns = a.segments.flatMap((s) => s.turns);
    expect(allTurns).toHaveLength(1);
    expect(allTurns[0].speaker).toBe('Alice');
    // Trailing whitespace got absorbed into the extended range
    expect(allTurns[0].endOffset).toBe(text.length);
  });

  it('absorbs leading whitespace into the first range', () => {
    const text = '\n\nAlice speaks.';
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 2, endOffset: text.length, speaker: 'Alice' },
      ],
      text,
      speakers: [{ speaker: 'Alice', voice: 'Aoede' }, { speaker: 'Narrator', voice: 'Charon' }],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    const allTurns = a.segments.flatMap((s) => s.turns);
    const narratorTurns = allTurns.filter((t) => t.speaker === 'Narrator');
    expect(narratorTurns).toHaveLength(0);
    expect(allTurns[0].startOffset).toBe(0); // swallowed the leading \n\n
  });

  it('preserves offsets on every turn', () => {
    const a = rangesToAssignments({
      ranges: [
        { id: 'r1', startOffset: 23, endOffset: 31, speaker: 'Alice' },
      ],
      text,
      speakers: [
        { speaker: 'Narrator', voice: 'Charon' },
        { speaker: 'Alice', voice: 'Aoede' },
      ],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    for (const seg of a.segments) {
      for (const turn of seg.turns) {
        expect(turn.startOffset).toBeTypeOf('number');
        expect(turn.endOffset).toBeTypeOf('number');
        expect(turn.text).toBe(text.slice(turn.startOffset!, turn.endOffset!));
      }
    }
  });

  it('sets the section-level stylePrompt on the assignments', () => {
    const a = rangesToAssignments({
      ranges: [],
      text: 'x'.repeat(10),
      speakers: [{ speaker: 'Narrator', voice: 'Charon' }],
      sectionStylePrompt: NARRATOR_STYLE,
      contentHash: 'h',
    });
    expect(a.stylePrompt).toBe(NARRATOR_STYLE);
  });

  it('OMITS the section-level stylePrompt when empty (ElevenLabs path) — must not emit "" (fails voiceAssignmentsV2Schema .min(1) → 400)', () => {
    const a = rangesToAssignments({
      ranges: [{ id: 'r1', startOffset: 0, endOffset: 10, speaker: 'Narrator' }],
      text: 'x'.repeat(10),
      speakers: [{ speaker: 'Narrator', voice: 'JBFqnCBsd6RMkjVDRZzb' }],
      sectionStylePrompt: '',
      contentHash: 'h',
    });
    expect(a.stylePrompt).toBeUndefined();
    expect('stylePrompt' in a).toBe(false);
    // Segments likewise carry no empty stylePrompt.
    for (const seg of a.segments) expect(seg.stylePrompt).toBeUndefined();
  });
});

describe('assignmentsToRanges — reverse direction', () => {
  it('reconstructs ranges from offset-enriched turns', () => {
    const assignments: VoiceAssignmentsV2 = {
      version: 2,
      contentHash: 'h',
      updatedAt: '',
      stylePrompt: NARRATOR_STYLE,
      speakers: [{ speaker: 'Narrator', voice: 'Charon' }, { speaker: 'Alice', voice: 'Aoede' }],
      segments: [
        {
          id: 's1',
          stylePrompt: NARRATOR_STYLE,
          turns: [
            { id: 't1', speaker: 'Narrator', text: 'Es war.', startOffset: 0, endOffset: 7 },
            { id: 't2', speaker: 'Alice', text: 'Hallo!', startOffset: 8, endOffset: 14 },
          ],
        },
      ],
    };
    const ranges = assignmentsToRanges(assignments);
    expect(ranges).toHaveLength(2);
    expect(ranges[0].speaker).toBe('Narrator');
    expect(ranges[1].speaker).toBe('Alice');
    expect(ranges[0].startOffset).toBe(0);
    expect(ranges[1].endOffset).toBe(14);
  });

  it('marks override when a segment stylePrompt differs from assignments stylePrompt', () => {
    const assignments: VoiceAssignmentsV2 = {
      version: 2,
      contentHash: 'h',
      updatedAt: '',
      stylePrompt: NARRATOR_STYLE,
      speakers: [{ speaker: 'Alice', voice: 'Aoede' }],
      segments: [
        {
          id: 's1',
          stylePrompt: HEATED_STYLE,
          turns: [
            { id: 't1', speaker: 'Alice', text: 'Stop!', startOffset: 0, endOffset: 5 },
          ],
        },
      ],
    };
    const ranges = assignmentsToRanges(assignments);
    expect(ranges[0].stylePromptOverride).toBe(HEATED_STYLE);
  });

  it('skips turns without offsets', () => {
    const assignments: VoiceAssignmentsV2 = {
      version: 2,
      contentHash: 'h',
      updatedAt: '',
      stylePrompt: NARRATOR_STYLE,
      speakers: [{ speaker: 'Alice', voice: 'Aoede' }],
      segments: [
        {
          id: 's1',
          stylePrompt: NARRATOR_STYLE,
          turns: [
            { id: 't1', speaker: 'Alice', text: 'No offsets here' },
          ],
        },
      ],
    };
    const ranges = assignmentsToRanges(assignments);
    expect(ranges).toHaveLength(0);
  });
});

describe('getSpeakerColor', () => {
  it('returns a deterministic color for a given speaker', () => {
    const names = ['Narrator', 'Alice', 'Bob'];
    const c1 = getSpeakerColor('Alice', names);
    const c2 = getSpeakerColor('Alice', names);
    expect(c1).toBe(c2);
  });

  it('different speakers get different colors (for <= palette size)', () => {
    const names = ['A', 'B', 'C'];
    const colors = names.map((n) => getSpeakerColor(n, names));
    const unique = new Set(colors);
    expect(unique.size).toBe(3);
  });

  it('falls back to hash when speaker not in list', () => {
    const color = getSpeakerColor('Unknown', ['A', 'B']);
    expect(VOICE_COLORS).toContainEqual(color);
  });
});

describe('formatTurnForMiddleware', () => {
  it('passes character text through VERBATIM (no period appended)', () => {
    // Empirical finding: Gemini renders natural grammatical input better
    // than "cleaned" sentences. "Ich habe es nicht eilig" ("I'm in no hurry") stays unchanged.
    expect(formatTurnForMiddleware({
      speaker: 'Isander', text: 'Ich habe es nicht eilig',
    })).toBe('Ich habe es nicht eilig');
  });

  it('strips leading punctuation from narrator attribution fragments', () => {
    // Leading commas/periods from parser attribution greediness cause Gemini
    // to mispronounce or pause. Strip them; the prose remains intact.
    expect(formatTurnForMiddleware({
      speaker: 'Narrator', text: ', antwortete sie sanft.',
    })).toBe('antwortete sie sanft.');
    expect(formatTurnForMiddleware({
      speaker: 'Narrator', text: '. Er schüttelte den Kopf.',
    })).toBe('Er schüttelte den Kopf.');
    expect(formatTurnForMiddleware({
      speaker: 'Narrator', text: ': sagte er leise.',
    })).toBe('sagte er leise.');
  });

  it('prepends audio tags (the only transformation kept)', () => {
    expect(formatTurnForMiddleware({
      speaker: 'Isander', text: 'Stop!', tags: ['shouting'],
    })).toBe('[shouting] Stop!');
  });

  it('handles no tags (returns text as-is)', () => {
    expect(formatTurnForMiddleware({
      speaker: 'Narrator', text: 'Some narration.',
    })).toBe('Some narration.');
  });

  it('strips quote-glyph-only narrator phantoms to empty (2026-05-12 LLM bug guard)', () => {
    // The parser sometimes emits a Narrator segment whose entire text is the
    // closing + opening quote glyphs between two adjacent character lines
    // ("„\n\n„"). Vertex TTS returns "no audio data" for these. The sanitizer
    // collapses them to "" so the upstream segment-drop path discards them.
    expect(formatTurnForMiddleware({ speaker: 'Narrator', text: '„\n\n„' })).toBe('');
    expect(formatTurnForMiddleware({ speaker: 'Narrator', text: '"\n\n"' })).toBe('');
    expect(formatTurnForMiddleware({ speaker: 'Narrator', text: '«»' })).toBe('');
    expect(formatTurnForMiddleware({ speaker: 'Narrator', text: '‚\n\n‛' })).toBe('');
  });

  it('strips leading + trailing quote glyphs but preserves sentence-final punctuation', () => {
    // Closing quote glyph must be stripped (TTS would mispronounce it), period
    // stays in (Gemini uses it for intonation/prosody).
    expect(formatTurnForMiddleware({
      speaker: 'Narrator',
      text: 'Er packte Anton am Kragen und zog ihn ans Licht. „',
    })).toBe('Er packte Anton am Kragen und zog ihn ans Licht.');
    expect(formatTurnForMiddleware({
      speaker: 'Narrator',
      text: '", dröhnte eine Stimme. „',
    })).toBe('dröhnte eine Stimme.');
  });
});

describe('prependTagsToText', () => {
  it('returns text unchanged when tags empty', () => {
    expect(prependTagsToText('Hello', undefined)).toBe('Hello');
    expect(prependTagsToText('Hello', [])).toBe('Hello');
  });

  it('prepends tags with brackets and separator', () => {
    expect(prependTagsToText('Stop!', ['shouting'])).toBe('[shouting] Stop!');
    expect(prependTagsToText('I know.', ['sighs', 'whispers'])).toBe('[sighs] [whispers] I know.');
  });
});

describe('estimateBillingCharacters', () => {
  const SECTION_STYLE = 'Ruhig erzählt:'; // 14 chars

  it('returns 0 for empty ranges', () => {
    expect(estimateBillingCharacters([], SECTION_STYLE)).toBe(0);
  });

  it('sums covered text + section style prompt for a single range', () => {
    const ranges: VoiceRange[] = [
      { id: 'r1', startOffset: 0, endOffset: 100, speaker: 'N' },
    ];
    // 100 (text) + 14 (section style) = 114
    expect(estimateBillingCharacters(ranges, SECTION_STYLE)).toBe(114);
  });

  it('uses stylePromptOverride when set, not the section default', () => {
    const override = 'Wütend gesprochen:'; // 18 chars
    const ranges: VoiceRange[] = [
      { id: 'r1', startOffset: 0, endOffset: 50, speaker: 'A', stylePromptOverride: override },
    ];
    // 50 + 18 = 68 — section style (14) MUST NOT be added on top
    expect(estimateBillingCharacters(ranges, SECTION_STYLE)).toBe(68);
  });

  it('falls back to section style when override is whitespace-only', () => {
    const ranges: VoiceRange[] = [
      { id: 'r1', startOffset: 0, endOffset: 50, speaker: 'A', stylePromptOverride: '   ' },
    ];
    // Whitespace override → ignored, section style used: 50 + 14 = 64
    expect(estimateBillingCharacters(ranges, SECTION_STYLE)).toBe(64);
  });

  it('sums style prompt per range (multi-range section)', () => {
    const ranges: VoiceRange[] = [
      { id: 'r1', startOffset: 0, endOffset: 30, speaker: 'N' },
      { id: 'r2', startOffset: 30, endOffset: 80, speaker: 'A' },
    ];
    // (30 + 14) + (50 + 14) = 108
    expect(estimateBillingCharacters(ranges, SECTION_STYLE)).toBe(108);
  });

  it('handles empty section style without crashing', () => {
    const ranges: VoiceRange[] = [
      { id: 'r1', startOffset: 0, endOffset: 40, speaker: 'N' },
    ];
    expect(estimateBillingCharacters(ranges, '')).toBe(40);
  });
});

describe('findTurnOffsets — whitespace-tolerant verbatim matching', () => {
  it('exact match returns precise offsets (fast path)', () => {
    const text = 'Hallo Welt. Wie geht es dir?';
    const m = findTurnOffsets(text, 'Wie geht es dir?', 0);
    expect(m).toEqual({ start: 12, end: 28 });
  });

  it('matches across a collapsed paragraph break (\\n\\n → space)', () => {
    // Section keeps the paragraph break; the LLM emitted the turn with the
    // break collapsed to a single space (observed in real parser output).
    const text = 'Erster Absatz Ende.\n\nZweiter Absatz Anfang.';
    const needle = 'Erster Absatz Ende. Zweiter Absatz Anfang.'; // collapsed
    expect(text.indexOf(needle)).toBe(-1); // strict match would drop it
    const m = findTurnOffsets(text, needle, 0);
    expect(m).not.toBeNull();
    // Real offsets span the original text incl. the "\n\n".
    expect(text.slice(m!.start, m!.end)).toBe(text);
  });

  it('handles regex metacharacters in the needle (quotes, ?, ., parens)', () => {
    const text = 'Sie fragte:\n\n"Was (wirklich)?" Und dann... nichts.';
    const needle = 'Sie fragte: "Was (wirklich)?" Und dann... nichts.';
    const m = findTurnOffsets(text, needle, 0);
    expect(m).not.toBeNull();
    expect(text.slice(m!.start, m!.end)).toBe(text);
  });

  it('respects the forward cursor (matches the occurrence at/after fromOffset)', () => {
    const text = 'Echo. Pause. Echo. Ende.';
    const first = findTurnOffsets(text, 'Echo.', 0)!;
    expect(first.start).toBe(0);
    const second = findTurnOffsets(text, 'Echo.', first.end)!;
    expect(second.start).toBe(13);
  });

  it('returns null when the text is genuinely absent', () => {
    expect(findTurnOffsets('Nur dieser Satz.', 'Ein anderer Satz', 0)).toBeNull();
  });

  it('returns null for a whitespace-only needle', () => {
    expect(findTurnOffsets('Irgendein Text', '   \n  ', 0)).toBeNull();
  });
});
