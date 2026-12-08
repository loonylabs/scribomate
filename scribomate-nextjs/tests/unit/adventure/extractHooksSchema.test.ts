/**
 * extractHooksOutputSchema — regression guard for the `reason: null` bug.
 *
 * Gemini-3.1-flash-lite stochastically emits `"reason": null` when
 * isPlayable=true (semantic JSON for "no rejection reason"). The schema
 * must accept both shapes (null and omitted) without crashing.
 *
 * Observed failure: an /api/adventure/extract/initiate call returned
 * `{"isPlayable": true, "reason": null, ...}`, Zod rejected it with
 * `expected string, received null`, the job was refunded but the user saw
 * an error, while a retry (lucky stochastic draw with a string reason)
 * succeeded. Without this guard, regressing the schema back to
 * `z.string().optional()` would silently re-introduce the bug.
 */
import { describe, it, expect } from 'vitest';
import { extractHooksOutputSchema } from '@/lib/api/schemas/adventure.schemas';
import { maxHooksForAge } from '@/usecases/ai-usecases/adventure/extract-hooks.usecase';

const validHook = {
  id: 'hook_001',
  title: { de: 'Titel', en: 'Title' },
  pitch: { de: 'Pitch', en: 'Pitch' },
  summary: { de: 'Summary', en: 'Summary' },
  protagonistEntityId: '00000000-0000-4000-8000-000000000401',
  mainCharacterEntityIds: ['00000000-0000-4000-8000-000000000402'],
  keyLocationHints: ['Wald'],
  winConditionDraft: 'Win',
  centralConflict: 'Conflict',
  adventureGenre: 'mystery' as const,
  themes: ['Mut'],
  naturalSize: 'standard' as const,
  sourceSectionIds: ['sec_1'],
  playerArchetype: { de: 'Ein mutiger Junge.', en: 'A brave boy.' },
  // The max-context refactor added two required
  // hook fields: playerEntityId (which book character the player inhabits)
  // and narrativeFraming (how the quest relates to the book plot).
  playerEntityId: '00000000-0000-4000-8000-000000000401',
  narrativeFraming: 'side-quest' as const,
};

describe('extractHooksOutputSchema — reason field', () => {
  it('accepts reason: null when isPlayable=true (real Gemini output shape)', () => {
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: true,
      reason: null,
      hooks: [validHook],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      // null is normalized to undefined so downstream code only sees one shape
      expect(result.data.reason).toBeUndefined();
    }
  });

  it('accepts reason: omitted when isPlayable=true', () => {
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: true,
      hooks: [validHook],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.reason).toBeUndefined();
    }
  });

  it('accepts reason: string when isPlayable=false (rejection path)', () => {
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: false,
      reason: 'Keine Welt-Substanz: nur ein Charakter und kein benannter Ort.',
      hooks: [],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.reason).toBe(
        'Keine Welt-Substanz: nur ein Charakter und kein benannter Ort.',
      );
    }
  });

  it('accepts reason: string when isPlayable=true (LLM explained why playable)', () => {
    // The successful retry in that failure case actually emitted this shape —
    // both null and a string must succeed, since the LLM picks stochastically.
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: true,
      reason:
        'Die Geschichte bietet eine klare Protagonistin und ein magisches System.',
      hooks: [validHook],
    });

    expect(result.success).toBe(true);
  });

  it('rejects reason: number (genuinely wrong type)', () => {
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: true,
      reason: 42,
      hooks: [validHook],
    });

    expect(result.success).toBe(false);
  });

  it('rejects legacy `tone` field (post-genre-refactor)', () => {
    // The schema no longer knows `tone` — silent acceptance would mask drift.
    const { adventureGenre: _omit, ...hookNoGenre } = validHook;
    void _omit;
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: true,
      hooks: [{ ...hookNoGenre, tone: 'mysterious' }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects unknown adventureGenre values', () => {
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: true,
      hooks: [{ ...validHook, adventureGenre: 'horror' }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects naturalSize: "epic" — only compact + standard are valid', () => {
    // Regression guard: epic was the third naturalSize value until the
    // 2-size focus refactor. Re-introducing it would silently expand
    // the build scope back to 90-action / ~45-min adventures.
    const result = extractHooksOutputSchema.safeParse({
      isPlayable: true,
      hooks: [{ ...validHook, naturalSize: 'epic' }],
    });

    expect(result.success).toBe(false);
  });
});

describe('maxHooksForAge — altersadaptive Hook-Obergrenze', () => {
  it.each([
    ['7-8', 2],
    ['9-11', 3],
    ['12-13', 4],
    ['14+', 4],
  ] as const)('returns %i hooks for ageGroup %s', (ageGroup, expected) => {
    expect(maxHooksForAge(ageGroup)).toBe(expected);
  });
});
