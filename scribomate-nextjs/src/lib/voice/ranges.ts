/**
 * Multi-Voice V2 — Range helpers.
 *
 * The editor UI works with a flat `VoiceRange[]` array (offset-based,
 * matching the section's plain text). Persistence uses the V2
 * `segments[].turns[]` shape. These helpers convert between the two:
 *
 *   assignmentsToRanges()  —  V2 (persistence)  →  Range[]   (UI)
 *   rangesToAssignments()  —  Range[]   (UI)    →  V2 (persistence)
 *
 * The serializer also enforces the middleware's 2-speaker-per-segment
 * constraint automatically: any contiguous group of ranges with 3+ distinct
 * speakers is split into sub-segments at natural speaker-change boundaries.
 */

import type {
  VoiceAssignmentsV2,
  VoiceAssignmentSegment,
  VoiceAssignmentSpeaker,
  VoiceAssignmentTurn,
  VoiceRange,
  VoiceId,
  VoiceResolutionSource,
} from './types';
import type { InlineAudioTag } from './constants';
import { DIALOG_LIMITS } from './constants';
import type { Locale } from '@/lib/ai/schemas/types';

// ---------------------------------------------------------------------------
// ID helper — works in both browser and Node
// ---------------------------------------------------------------------------

function newId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// V2 → UI ranges
// ---------------------------------------------------------------------------

/**
 * Extract offset-based ranges from V2 assignments. Turns without offsets are
 * skipped (warning logged upstream).
 *
 * A turn's segment counts as having a `stylePromptOverride` when its
 * `segment.stylePrompt` differs from the section-level `assignments.stylePrompt`.
 */
export function assignmentsToRanges(a: VoiceAssignmentsV2): VoiceRange[] {
  const sectionStyle = a.stylePrompt ?? a.segments[0]?.stylePrompt ?? '';
  const ranges: VoiceRange[] = [];

  for (const seg of a.segments) {
    const isOverride = seg.stylePrompt !== sectionStyle;
    for (const turn of seg.turns) {
      if (turn.startOffset === undefined || turn.endOffset === undefined) continue;
      // Skip whitespace-only turns (legacy data may still contain them)
      if (turn.text.trim().length === 0) continue;
      // Skip narrator turns that were auto-generated to fill unassigned gaps —
      // they must not reappear as editor ranges after a save/reload cycle.
      if (turn.implicit) continue;
      ranges.push({
        id: turn.id,
        startOffset: turn.startOffset,
        endOffset: turn.endOffset,
        speaker: turn.speaker,
        stylePromptOverride: isOverride ? seg.stylePrompt : undefined,
        tags: turn.suggestedTags,
        ttsText: turn.ttsText,
      });
    }
  }

  return ranges.sort((a, b) => a.startOffset - b.startOffset);
}

// ---------------------------------------------------------------------------
// Verbatim turn → section offset matching (whitespace-tolerant)
// ---------------------------------------------------------------------------

/**
 * Locate a parser-emitted turn `text` inside the section text, tolerant of
 * whitespace differences, returning the REAL section offsets.
 *
 * The dialog-parser LLM is instructed to emit verbatim substrings, but it
 * routinely collapses paragraph breaks ("\n\n") into a single space when it
 * merges consecutive same-speaker prose into one long turn. A strict
 * `indexOf` then misses, the whole turn is dropped in domainPersistence, and
 * the dropped span becomes one large implicit-Narrator gap that the editor
 * skips on reload — i.e. a big "unassigned" block. (Bug 2026-05-31, surfaced
 * when first-person narration merged multi-paragraph spans into one protagonist turn.)
 *
 * Strategy:
 *   1. Exact `indexOf` from `fromOffset` (fast path — exact offsets).
 *   2. On miss: retry with every run of whitespace in the (trimmed) needle
 *      treated as `\s+`, anchored at/after `fromOffset`. Returns the matched
 *      span's real offsets so the range still aligns to the section text.
 *
 * Returns null when neither strategy finds the text at/after `fromOffset`.
 */
export function findTurnOffsets(
  sectionText: string,
  turnText: string,
  fromOffset: number,
): { start: number; end: number } | null {
  const exact = sectionText.indexOf(turnText, fromOffset);
  if (exact >= 0) return { start: exact, end: exact + turnText.length };

  const trimmed = turnText.trim();
  if (trimmed.length === 0) return null;

  // Whitespace-flexible regex: split needle on whitespace, escape regex
  // metacharacters per token, rejoin with `\s+`. Linear (no nested
  // quantifiers) → no catastrophic backtracking.
  const pattern = trimmed
    .split(/\s+/)
    .map((tok) => tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  const m = sectionText.slice(fromOffset).match(new RegExp(pattern));
  if (!m || m.index === undefined) return null;
  return { start: fromOffset + m.index, end: fromOffset + m.index + m[0].length };
}

// ---------------------------------------------------------------------------
// Coverage / gaps
// ---------------------------------------------------------------------------

export interface RangeGap {
  startOffset: number;
  endOffset: number;
}

export interface CoverageInfo {
  /** 0..1 — fraction of the text that is assigned to a range. */
  coverage: number;
  gaps: RangeGap[];
  /** Character count covered by assigned ranges. */
  assignedChars: number;
  totalChars: number;
}

/**
 * Compute coverage + gaps for the current range set. Ranges are expected to
 * be non-overlapping (enforced by the editor).
 */
export function computeCoverage(ranges: VoiceRange[], textLength: number): CoverageInfo {
  const sorted = [...ranges].sort((a, b) => a.startOffset - b.startOffset);
  const gaps: RangeGap[] = [];
  let cursor = 0;
  let assigned = 0;
  for (const r of sorted) {
    if (r.startOffset > cursor) {
      gaps.push({ startOffset: cursor, endOffset: r.startOffset });
    }
    assigned += Math.max(0, r.endOffset - r.startOffset);
    cursor = Math.max(cursor, r.endOffset);
  }
  if (cursor < textLength) {
    gaps.push({ startOffset: cursor, endOffset: textLength });
  }
  return {
    coverage: textLength > 0 ? assigned / textLength : 1,
    gaps,
    assignedChars: assigned,
    totalChars: textLength,
  };
}

// ---------------------------------------------------------------------------
// UI ranges → V2 (serialization for persistence + middleware)
// ---------------------------------------------------------------------------

export interface RangesToAssignmentsInput {
  ranges: VoiceRange[];
  text: string;
  speakers: VoiceAssignmentSpeaker[];
  /** Section-level default style prompt (applied to ranges without override). */
  sectionStylePrompt: string;
  contentHash: string;
  /** Default speaker used to fill gaps between ranges. */
  narratorSpeaker?: string;
  /** Carry over last successful generation URL + timestamp on save. */
  audioUrl?: string;
  generatedAt?: string;
}

/**
 * Serialize flat ranges into V2 assignments ready for persistence and for the
 * middleware's synthesizeDialog().
 *
 * Algorithm:
 *   1. Sort ranges by startOffset.
 *   2. Fill gaps between ranges with implicit `narratorSpeaker` ranges so the
 *      whole section text is covered — the middleware needs every character.
 *   3. Walk the covered list and group ranges into segments. Open a new
 *      segment when:
 *        a) the effective stylePrompt changes (override vs. default)
 *        b) adding the next range would exceed 2 distinct speakers
 *        c) the text byte budget per segment would be exceeded
 *   4. Each range becomes one turn with preserved offsets.
 */
export function rangesToAssignments(input: RangesToAssignmentsInput): VoiceAssignmentsV2 {
  const {
    ranges, text, speakers, sectionStylePrompt, contentHash,
    narratorSpeaker = 'Narrator',
    audioUrl, generatedAt,
  } = input;

  const sorted = [...ranges].sort((a, b) => a.startOffset - b.startOffset);

  // Step 1+2: close gaps so the entire text is covered.
  //
  // Whitespace-only gaps (e.g. " " or "\n\n" between two ranges) are NOT
  // materialized as their own narrator turns — they would fail preflight
  // (EMPTY_TURN_TEXT on .trim()). Instead we silently extend the previous
  // range to swallow them, or (if there is no previous range yet) prefix
  // them to the next range. This guarantees every produced turn has real
  // content.
  const covered: VoiceRange[] = [];
  let cursor = 0;
  let pendingLeadingWs: number = 0; // character count of leading whitespace not yet absorbed

  for (const r of sorted) {
    if (r.startOffset > cursor) {
      const gapText = text.slice(cursor, r.startOffset);
      if (gapText.trim().length === 0) {
        // Whitespace-only gap — merge into previous covered range if any.
        if (covered.length > 0) {
          const prev = covered[covered.length - 1];
          covered[covered.length - 1] = { ...prev, endOffset: r.startOffset };
        } else {
          // No previous range yet — attach to the NEXT range we're about to push.
          pendingLeadingWs = r.startOffset - cursor;
        }
      } else {
        covered.push({
          id: newId(),
          startOffset: cursor,
          endOffset: r.startOffset,
          speaker: narratorSpeaker,
          implicit: true,
        });
      }
    }

    // Push the incoming range, optionally extended to absorb leading whitespace.
    covered.push(
      pendingLeadingWs > 0
        ? { ...r, startOffset: r.startOffset - pendingLeadingWs }
        : r,
    );
    pendingLeadingWs = 0;
    cursor = Math.max(cursor, r.endOffset);
  }

  // Trailing text after the last range.
  if (cursor < text.length) {
    const trailing = text.slice(cursor);
    if (trailing.trim().length === 0) {
      // Whitespace-only trailer — extend the previous range if any; otherwise drop.
      if (covered.length > 0) {
        const prev = covered[covered.length - 1];
        covered[covered.length - 1] = { ...prev, endOffset: text.length };
      }
    } else {
      covered.push({
        id: newId(),
        startOffset: cursor,
        endOffset: text.length,
        speaker: narratorSpeaker,
        implicit: true,
      });
    }
  }

  // Step 3+4: group into segments.
  interface WorkingSegment {
    stylePrompt: string;
    turns: VoiceAssignmentTurn[];
    distinctSpeakers: Set<string>;
    textBytes: number;
  }

  const segments: VoiceAssignmentSegment[] = [];
  let current: WorkingSegment | null = null;

  const flush = () => {
    if (current) {
      segments.push({
        id: newId(),
        // stylePrompt is vestigial (legacy Gemini); only emit when non-empty.
        ...(current.stylePrompt ? { stylePrompt: current.stylePrompt } : {}),
        turns: current.turns,
      });
      current = null;
    }
  };

  // Narrator-isolation rule — verified against the canonical test script
  // (tts-middleware/scripts/manual-test-gemini-dialog.ts). Gemini 3.1 Flash
  // TTS expects the pattern:
  //   - Narrator segments are SOLO (single-voice request)
  //   - Multi-voice segments contain exactly 2 DIALOG CHARACTERS (never the narrator)
  // Mixing Narrator + Character in the same segment makes Gemini lose the
  // voice-handoff cue and read the whole block with one voice. Therefore:
  // transitions between Narrator and non-Narrator always start a new segment.
  const isNarrator = (speaker: string) => speaker === narratorSpeaker;

  for (const r of covered) {
    const effectiveStyle = r.stylePromptOverride ?? sectionStylePrompt;
    const rawText = text.slice(r.startOffset, r.endOffset);
    // Skip empty AND whitespace-only slices — preflight would reject them
    // as EMPTY_TURN_TEXT otherwise. (Shouldn't happen after the gap-merging
    // pass above, but defensive.)
    if (rawText.trim().length === 0) continue;

    const turnLine = `${r.speaker}: ${rawText}`;
    const turnBytes = byteLength(turnLine) + 1; // +1 for separator newline

    const turn: VoiceAssignmentTurn = {
      id: r.id,
      speaker: r.speaker,
      text: rawText,
      startOffset: r.startOffset,
      endOffset: r.endOffset,
      ...(r.tags && r.tags.length > 0 ? { suggestedTags: r.tags } : {}),
      ...(r.ttsText ? { ttsText: r.ttsText } : {}),
      ...(r.implicit ? { implicit: true } : {}),
    };

    // Decide whether to extend the current segment or start a new one
    const wouldBeSpeakers = current
      ? new Set([...current.distinctSpeakers, r.speaker])
      : new Set([r.speaker]);
    const wouldBeBytes = current ? current.textBytes + turnBytes : turnBytes;

    // Narrator-isolation: any transition across the narrator boundary
    // forces a new segment.
    const currentHasNarrator = current
      ? Array.from(current.distinctSpeakers).some(isNarrator)
      : false;
    const narratorBoundary = current ? currentHasNarrator !== isNarrator(r.speaker) : false;

    const needNewSegment =
      !current
      || current.stylePrompt !== effectiveStyle
      || narratorBoundary
      || wouldBeSpeakers.size > DIALOG_LIMITS.MAX_SPEAKERS_PER_SEGMENT
      || wouldBeBytes > DIALOG_LIMITS.MAX_TEXT_BYTES_PER_SEGMENT;

    if (needNewSegment) {
      flush();
      current = {
        stylePrompt: effectiveStyle,
        turns: [turn],
        distinctSpeakers: new Set([r.speaker]),
        textBytes: turnBytes,
      };
    } else {
      current!.turns.push(turn);
      current!.distinctSpeakers.add(r.speaker);
      current!.textBytes = wouldBeBytes;
    }
  }
  flush();

  // Speaker-appropriate stylePrompt is now the responsibility of the LLM
  // parser (dialog-parser.usecase.ts SYSTEM_PROMPT), which emits one prompt
  // per segment tailored to the segment's ACTUAL speakers (narrator-only vs.
  // character-only vs. dialog). A blanket override at this stage would
  // clobber correct per-speaker direction — see the "Turbosahne got a
  // narrator-style prompt" bug (2026-04-17).

  return {
    version: 2,
    contentHash,
    updatedAt: new Date().toISOString(),
    // stylePrompt is vestigial (legacy Gemini); omit when empty so it passes
    // voiceAssignmentsV2Schema (stylePromptSchema is .min(1) when present).
    ...(sectionStylePrompt ? { stylePrompt: sectionStylePrompt } : {}),
    speakers,
    segments,
    ...(audioUrl ? { audioUrl } : {}),
    ...(generatedAt ? { generatedAt } : {}),
  };
}

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

// ---------------------------------------------------------------------------
// Range mutation helpers (editor)
// ---------------------------------------------------------------------------

/**
 * Insert a new range. Existing overlapping ranges are truncated / split so
 * the new range wins (last-write-wins at the character level).
 */
export function addOrReplaceRange(
  existing: VoiceRange[],
  next: Omit<VoiceRange, 'id'> & { id?: string },
): VoiceRange[] {
  const id = next.id ?? newId();
  const result: VoiceRange[] = [];
  for (const r of existing) {
    // No overlap
    if (r.endOffset <= next.startOffset || r.startOffset >= next.endOffset) {
      result.push(r);
      continue;
    }
    // Completely swallowed by next → drop
    if (r.startOffset >= next.startOffset && r.endOffset <= next.endOffset) {
      continue;
    }
    // next lies fully inside r → split r into before + after
    if (r.startOffset < next.startOffset && r.endOffset > next.endOffset) {
      result.push({ ...r, id: newId(), endOffset: next.startOffset });
      result.push({ ...r, id: newId(), startOffset: next.endOffset });
      continue;
    }
    // r overlaps left side of next
    if (r.startOffset < next.startOffset && r.endOffset <= next.endOffset) {
      result.push({ ...r, endOffset: next.startOffset });
      continue;
    }
    // r overlaps right side of next
    if (r.startOffset >= next.startOffset && r.endOffset > next.endOffset) {
      result.push({ ...r, startOffset: next.endOffset });
      continue;
    }
  }
  result.push({ ...next, id });
  return result.sort((a, b) => a.startOffset - b.startOffset);
}

/**
 * Delete a range by id.
 */
export function removeRange(existing: VoiceRange[], id: string): VoiceRange[] {
  return existing.filter((r) => r.id !== id);
}

/**
 * Update a range in place by id.
 */
export function updateRange(
  existing: VoiceRange[],
  id: string,
  patch: Partial<Omit<VoiceRange, 'id' | 'startOffset' | 'endOffset'>>,
): VoiceRange[] {
  return existing.map((r) => (r.id === id ? { ...r, ...patch } : r));
}

/**
 * Resize one edge of an existing range by dragging its boundary to `newOffset`.
 * The adjacent neighbor on that side gets shrunk by the same delta so the
 * coverage stays gap-free. If the neighbor becomes zero-length, it's removed.
 *
 * Invariants upheld:
 *  - Ranges remain non-overlapping and sorted by `startOffset`.
 *  - The resized range keeps `endOffset > startOffset` (at least 1 char).
 *  - `newOffset` is clamped so it cannot cross the range's opposite edge
 *    and cannot cross the neighbor's opposite edge.
 *  - If there is no neighbor on that side (edge-of-text), the boundary can
 *    move freely between 0 and `textLength` (respecting the other clamps).
 *
 * Returns the input array unchanged if `rangeId` is unknown or the move is
 * a no-op.
 */
export function resizeRangeBoundary(
  existing: VoiceRange[],
  rangeId: string,
  side: 'left' | 'right',
  newOffset: number,
  textLength: number,
): VoiceRange[] {
  const sorted = [...existing].sort((a, b) => a.startOffset - b.startOffset);
  const idx = sorted.findIndex((r) => r.id === rangeId);
  if (idx < 0) return existing;
  const target = sorted[idx];
  const neighbor = side === 'left' ? sorted[idx - 1] : sorted[idx + 1];

  // Clamp against text bounds.
  let clamped = Math.max(0, Math.min(textLength, newOffset));

  if (side === 'left') {
    // Cannot cross target's right edge (must leave >=1 char).
    clamped = Math.min(clamped, target.endOffset - 1);
    // Cannot cross neighbor's left edge.
    if (neighbor) clamped = Math.max(clamped, neighbor.startOffset);
    else clamped = Math.max(clamped, 0);

    if (clamped === target.startOffset) return existing; // no-op

    // Adjacent = neighbor touches target (no gap). Adjacent neighbors always move
    // together to keep coverage gap-free. Non-adjacent neighbors (gap between them)
    // only get shrunk once the boundary has actually entered their range.
    const leftAdjacent = neighbor ? neighbor.endOffset === target.startOffset : false;
    const result: VoiceRange[] = [];
    for (let i = 0; i < sorted.length; i += 1) {
      const r = sorted[i];
      if (i === idx) {
        result.push({ ...r, startOffset: clamped });
      } else if (neighbor && i === idx - 1) {
        if (leftAdjacent || clamped < neighbor.endOffset) {
          const next = { ...r, endOffset: clamped };
          if (next.endOffset > next.startOffset) result.push(next);
        } else {
          result.push(r);
        }
      } else {
        result.push(r);
      }
    }
    return result;
  }

  // side === 'right'
  clamped = Math.max(clamped, target.startOffset + 1);
  if (neighbor) clamped = Math.min(clamped, neighbor.endOffset);
  else clamped = Math.min(clamped, textLength);

  if (clamped === target.endOffset) return existing; // no-op

  const rightAdjacent = neighbor ? neighbor.startOffset === target.endOffset : false;
  const result: VoiceRange[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const r = sorted[i];
    if (i === idx) {
      result.push({ ...r, endOffset: clamped });
    } else if (neighbor && i === idx + 1) {
      if (rightAdjacent || clamped > neighbor.startOffset) {
        const next = { ...r, startOffset: clamped };
        if (next.endOffset > next.startOffset) result.push(next);
      } else {
        result.push(r);
      }
    } else {
      result.push(r);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Color palette for range highlights
// ---------------------------------------------------------------------------

export interface VoiceColorConfig {
  bg: string;
  text: string;
  border: string;
  // Space-separated RGB triplet of the speaker's Tailwind-500 color. Used for
  // dynamic `rgb(R G B / alpha)` composition in inline styles (textmarker
  // highlighter gradient + minimal hover-edge handles). Kept as a raw triplet
  // rather than a Tailwind class because JIT cannot see interpolated class
  // names at build time.
  highlighterRgb: string;
}

export const VOICE_COLORS: VoiceColorConfig[] = [
  { bg: 'bg-violet-500/20',  text: 'text-violet-600 dark:text-violet-400',   border: 'border-violet-400/50', highlighterRgb: '139 92 246' },
  { bg: 'bg-blue-500/20',    text: 'text-blue-600 dark:text-blue-400',       border: 'border-blue-400/50',   highlighterRgb: '59 130 246' },
  { bg: 'bg-emerald-500/20', text: 'text-emerald-600 dark:text-emerald-400', border: 'border-emerald-400/50', highlighterRgb: '16 185 129' },
  { bg: 'bg-amber-500/20',   text: 'text-amber-600 dark:text-amber-400',     border: 'border-amber-400/50', highlighterRgb: '245 158 11' },
  { bg: 'bg-rose-500/20',    text: 'text-rose-600 dark:text-rose-400',       border: 'border-rose-400/50',  highlighterRgb: '244 63 94' },
  { bg: 'bg-cyan-500/20',    text: 'text-cyan-600 dark:text-cyan-400',       border: 'border-cyan-400/50',  highlighterRgb: '6 182 212' },
  { bg: 'bg-orange-500/20',  text: 'text-orange-600 dark:text-orange-400',   border: 'border-orange-400/50', highlighterRgb: '249 115 22' },
  { bg: 'bg-pink-500/20',    text: 'text-pink-600 dark:text-pink-400',       border: 'border-pink-400/50',  highlighterRgb: '236 72 153' },
];

/**
 * Resolve a deterministic color for a speaker name. Same name always gets
 * the same color across reloads. Narrator gets the first color consistently.
 */
export function getSpeakerColor(speakerName: string, allSpeakers: string[]): VoiceColorConfig {
  const sorted = [...allSpeakers].sort();
  const idx = sorted.indexOf(speakerName);
  if (idx < 0) {
    // Fallback to hash-based color
    let h = 0;
    for (let i = 0; i < speakerName.length; i++) h = ((h << 5) - h + speakerName.charCodeAt(i)) | 0;
    return VOICE_COLORS[Math.abs(h) % VOICE_COLORS.length];
  }
  return VOICE_COLORS[idx % VOICE_COLORS.length];
}

/**
 * Helper for tag rendering in turn text when serializing to middleware.
 * Re-exported for `dialogTTS.service.buildDialogRequest()`.
 */
export function prependTagsToText(text: string, tags: InlineAudioTag[] | undefined): string {
  if (!tags || tags.length === 0) return text;
  return tags.map((t) => `[${t}]`).join(' ') + ' ' + text;
}

/**
 * Format a turn's text for the middleware request.
 *
 * **Design decision (verified empirically 2026-04-17, revised 2026-04-25):**
 * Pass the turn text through to Gemini VERBATIM — no capitalization, no
 * quote-wrapping. Gemini 3.1 Flash TTS is trained on natural German prose
 * and uses the grammatical context to commit to the correct speaker.
 *
 * **Leading AND trailing punctuation/whitespace/quote-glyphs are stripped:**
 *   - Leading `,`, `.`, `:`, `;` + whitespace: the parser can greedily
 *     include attribution punctuation at the start of a narrator turn,
 *     e.g. `, antwortete sie` picks up the comma from `"Hallo!", rief er`.
 *     Gemini mispronounces or pauses on leading punctuation. Stripping gives
 *     clean prose without altering the grammatical content.
 *   - Trailing `,` + whitespace/newlines: same greediness on the character
 *     side produces `"Ente!,"` — the comma belongs to the narrator cue.
 *     Middleware concatenates turns with `\n`, so trailing whitespace would
 *     create paragraph-break artifacts.
 *   - Leading/trailing typographic quote glyphs (`„`, `"`, `"`, `‚`, `'`,
 *     `'`, `‛`, `«`, `»`, plus ASCII `"`/`'`): 2026-05-12 — the dialog
 *     parser sometimes emits a Narrator segment between two adjacent
 *     character turns whose entire text is just the closing + opening
 *     quote glyphs (e.g. `„\n\n„`). Vertex TTS returns "no audio data"
 *     for these phantom segments, crashing the whole render. Stripping
 *     collapses them to "" so the upstream segment-drop path in
 *     buildDialogRequest discards them silently. Sentence-final `.`/`?`/`!`
 *     are deliberately NOT stripped — Gemini uses them for intonation.
 *
 * Only other transformation: audio-tag prefix ([sigh] etc.).
 */
export function formatTurnForMiddleware(args: {
  speaker: string;
  text: string;
  tags?: InlineAudioTag[];
  /** Narrator-speaker name. Unused — retained for API compat. */
  narratorName?: string;
}): string {
  return prependTagsToText(
    args.text.replace(/^[\s,.:;„""''‚‛«»"']+|[,\s\n„""''‚‛«»"']+$/gu, ''),
    args.tags,
  );
}

// ---------------------------------------------------------------------------
// Billing estimate
// ---------------------------------------------------------------------------

/**
 * Estimate the character count the dialog-TTS middleware will bill for the
 * current ranges + style prompt. Sums each range's covered text plus its
 * effective style prompt (override → section default → empty).
 *
 * Slight over-count when adjacent same-speaker ranges merge into one segment
 * post-`rangesToAssignments` — that buffer is intentional (under-counting
 * would surprise users at billing time).
 */
export function estimateBillingCharacters(
  ranges: VoiceRange[],
  sectionStylePrompt: string,
): number {
  let total = 0;
  for (const r of ranges) {
    total += Math.max(0, r.endOffset - r.startOffset);
    const override = r.stylePromptOverride?.trim();
    const prompt = override ? r.stylePromptOverride! : sectionStylePrompt;
    total += (prompt ?? '').length;
  }
  return total;
}

const isNarratorName = (name: string): boolean => name.trim().toLowerCase() === 'narrator';

/**
 * The Narrator is an IMPLICIT speaker: `rangesToAssignments` attributes prose
 * gap-fill turns (and the parser attributes narration) to "Narrator", but it is
 * never in the parser's `speakers` roster. This adds it to `speakers[]` — but
 * ONLY when the materialized segments actually use it:
 *
 *   - used + missing  → resolve its voice (lazy) and append it. Without this,
 *     preflight rejects every Narrator turn as UNKNOWN_SPEAKER.
 *   - used + present  → no-op (already there).
 *   - unused          → no-op. Adding it unconditionally surfaces a phantom
 *     unused 3rd speaker in dialog-only / first-person sections (where prose is
 *     attributed to the protagonist, not the Narrator).
 *
 * `resolveNarrator` is invoked lazily — never called when the Narrator is unused,
 * so dialog-only sections incur no extra voice-resolution work.
 */
export async function ensureNarratorSpeaker(
  assignments: VoiceAssignmentsV2,
  resolveNarrator: () => Promise<{ voice: VoiceId; source: VoiceResolutionSource }>,
): Promise<VoiceAssignmentsV2> {
  const usesNarrator = assignments.segments.some((seg) =>
    seg.turns.some((t) => isNarratorName(t.speaker)),
  );
  const hasNarrator = assignments.speakers.some((s) => isNarratorName(s.speaker));
  if (!usesNarrator || hasNarrator) return assignments;

  const { voice, source } = await resolveNarrator();
  return {
    ...assignments,
    speakers: [...assignments.speakers, { speaker: 'Narrator', voice, source }],
  };
}
