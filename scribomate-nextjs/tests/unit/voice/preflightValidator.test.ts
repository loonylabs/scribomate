import { describe, it, expect } from 'vitest';
import { validateAssignments, estimateBillableCharacters } from '@/lib/voice/preflightValidator';
import type { VoiceAssignmentsV2 } from '@/lib/voice/types';

const SAMPLE_STYLE_PROMPT = 'Ruhiger, warmer Erzähler in einer sommerlichen Stimmung.';

function baseAssignments(overrides?: Partial<VoiceAssignmentsV2>): VoiceAssignmentsV2 {
  return {
    version: 2,
    contentHash: 'abc123',
    updatedAt: '2026-04-17T00:00:00Z',
    speakers: [
      { speaker: 'Narrator', voice: 'Charon' },
      { speaker: 'Alice', voice: 'Aoede' },
    ],
    segments: [
      {
        id: 'seg-1',
        stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [
          { id: 't1', speaker: 'Narrator', text: 'The night was calm.' },
          { id: 't2', speaker: 'Alice', text: 'Hello, world.' },
        ],
      },
    ],
    ...overrides,
  };
}

describe('validateAssignments', () => {
  it('passes for valid 2-speaker segment', () => {
    const result = validateAssignments(baseAssignments());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('fails TOO_MANY_SPEAKERS when segment uses 3 distinct speakers', () => {
    const a = baseAssignments({
      speakers: [
        { speaker: 'A', voice: 'Kore' },
        { speaker: 'B', voice: 'Puck' },
        { speaker: 'C', voice: 'Charon' },
      ],
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [
          { id: 't1', speaker: 'A', text: 'Hi' },
          { id: 't2', speaker: 'B', text: 'Hello' },
          { id: 't3', speaker: 'C', text: 'Hey' },
        ],
      }],
    });
    const result = validateAssignments(a);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === 'TOO_MANY_SPEAKERS')).toBe(true);
    expect(result.errors.find((e) => e.code === 'TOO_MANY_SPEAKERS')?.segmentIndex).toBe(0);
  });

  it('fails TEXT_TOO_LARGE when segment exceeds 3800 bytes', () => {
    const longText = 'x'.repeat(4000);
    const a = baseAssignments({
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [{ id: 't1', speaker: 'Narrator', text: longText }],
      }],
    });
    const result = validateAssignments(a);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === 'TEXT_TOO_LARGE')).toBe(true);
  });

  it('passes when segments have NO stylePrompt (ElevenLabs path — style checks dropped)', () => {
    const a = baseAssignments({
      segments: [{
        id: 's',
        turns: [{ id: 't1', speaker: 'Narrator', text: 'Hi' }],
      }],
    });
    const result = validateAssignments(a);
    expect(result.errors.some((e) => e.code === 'EMPTY_STYLE_PROMPT')).toBe(false);
    expect(result.valid).toBe(true);
  });

  it('fails EMPTY_SEGMENT when turns is empty', () => {
    const a = baseAssignments({
      segments: [{ id: 's', stylePrompt: SAMPLE_STYLE_PROMPT, turns: [] }],
    });
    const result = validateAssignments(a);
    expect(result.errors.some((e) => e.code === 'EMPTY_SEGMENT')).toBe(true);
  });

  it('fails UNKNOWN_SPEAKER when turn references an unassigned speaker', () => {
    const a = baseAssignments({
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [{ id: 't1', speaker: 'UnknownGhost', text: 'Hi' }],
      }],
    });
    const result = validateAssignments(a);
    expect(result.errors.some((e) => e.code === 'UNKNOWN_SPEAKER')).toBe(true);
    expect(result.errors.find((e) => e.code === 'UNKNOWN_SPEAKER')?.turnIndex).toBe(0);
  });

  it('fails EMPTY_TURN_TEXT for blank text', () => {
    const a = baseAssignments({
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [{ id: 't1', speaker: 'Narrator', text: '   ' }],
      }],
    });
    const result = validateAssignments(a);
    expect(result.errors.some((e) => e.code === 'EMPTY_TURN_TEXT')).toBe(true);
  });

  it('does NOT flag quote-glyph-only turns as EMPTY_TURN_TEXT (recoverable by sanitizer)', () => {
    // Intentional asymmetry with formatTurnForMiddleware: the validator stays
    // strict for genuinely empty text, but a quote-only phantom turn is a
    // recoverable LLM artefact handled silently in the TTS-request build path.
    // Failing here would hard-fail the whole pipeline for a problem the
    // sanitizer already drops. See 2026-05-12 bug analysis.
    const a = baseAssignments({
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [{ id: 't1', speaker: 'Narrator', text: '„\n\n„' }],
      }],
    });
    const result = validateAssignments(a);
    expect(result.errors.some((e) => e.code === 'EMPTY_TURN_TEXT')).toBe(false);
  });

  it('collects ALL errors, not just the first', () => {
    const longText = 'x'.repeat(4000);
    const a = baseAssignments({
      speakers: [{ speaker: 'A', voice: 'Kore' }],
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [
          { id: 't1', speaker: 'Unknown', text: longText },
          { id: 't2', speaker: 'AlsoUnknown', text: '' },
        ],
      }],
    });
    const result = validateAssignments(a);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('correctly reports segmentIndex for middle segments', () => {
    const a = baseAssignments({
      segments: [
        { id: 's1', stylePrompt: SAMPLE_STYLE_PROMPT, turns: [{ id: 't1', speaker: 'Narrator', text: 'Ok' }] },
        { id: 's2', stylePrompt: SAMPLE_STYLE_PROMPT, turns: [] }, // bad
        { id: 's3', stylePrompt: SAMPLE_STYLE_PROMPT, turns: [{ id: 't3', speaker: 'Narrator', text: 'End' }] },
      ],
    });
    const result = validateAssignments(a);
    expect(result.errors[0]?.segmentIndex).toBe(1);
  });

  it('handles multi-byte UTF-8 correctly (German umlauts)', () => {
    const umlauts = 'ü'.repeat(2000);
    const a = baseAssignments({
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [{ id: 't1', speaker: 'Narrator', text: umlauts }],
      }],
    });
    const result = validateAssignments(a);
    expect(result.errors.some((e) => e.code === 'TEXT_TOO_LARGE')).toBe(true);
  });

  // R59: validator returns interpolation context, not hardcoded message strings.
  it('emits structured context for UNKNOWN_SPEAKER (R59)', () => {
    const a = baseAssignments({
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [{ id: 't1', speaker: 'Bob', text: 'Hi' }],
      }],
    });
    const err = validateAssignments(a).errors.find((e) => e.code === 'UNKNOWN_SPEAKER');
    expect(err?.context).toEqual({ speaker: 'Bob' });
  });

  it('emits structured context for TOO_MANY_SPEAKERS (R59)', () => {
    const a = baseAssignments({
      speakers: [
        { speaker: 'A', voice: 'Kore' },
        { speaker: 'B', voice: 'Puck' },
        { speaker: 'C', voice: 'Charon' },
      ],
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [
          { id: 't1', speaker: 'A', text: 'Hi' },
          { id: 't2', speaker: 'B', text: 'Hello' },
          { id: 't3', speaker: 'C', text: 'Hey' },
        ],
      }],
    });
    const err = validateAssignments(a).errors.find((e) => e.code === 'TOO_MANY_SPEAKERS');
    expect(err?.context).toMatchObject({ count: 3, max: 2 });
  });

  it('emits structured context for TEXT_TOO_LARGE (R59)', () => {
    const longText = 'x'.repeat(4000);
    const a = baseAssignments({
      segments: [{
        id: 's', stylePrompt: SAMPLE_STYLE_PROMPT,
        turns: [{ id: 't1', speaker: 'Narrator', text: longText }],
      }],
    });
    const err = validateAssignments(a).errors.find((e) => e.code === 'TEXT_TOO_LARGE');
    expect(err?.context?.bytes).toBeGreaterThan(3800);
    expect(err?.context?.max).toBe(3800);
  });

  it('does NOT ship hardcoded message strings (R59)', () => {
    const a = baseAssignments({
      segments: [{ id: 's', stylePrompt: SAMPLE_STYLE_PROMPT, turns: [] }],
    });
    const err = validateAssignments(a).errors[0];
    // R59: validator is now code-only; UI resolves localized strings via i18n.
    expect((err as unknown as { message?: string }).message).toBeUndefined();
  });
});

describe('estimateBillableCharacters', () => {
  it('sums turns and stylePrompts', () => {
    const a = baseAssignments();
    const count = estimateBillableCharacters(a);
    expect(count).toBeGreaterThan(30);
  });
});
