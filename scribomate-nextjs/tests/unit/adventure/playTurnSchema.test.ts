/**
 * playTurnLLMOutputSchema — the LLM contract is narration-only.
 *
 * History: the schema used to carry a `mentionedLocations: string[]`
 * second field for "in der Ferne" ("in the distance") pills. That moved into the engine
 * (deterministic `requiredBeatId` diff in `turnEngine.finalize`),
 * so the schema is now strict `{ narration }`. Zod's default `.strip()`
 * silently discards any extra fields, which protects against cached
 * provider responses still emitting the old shape.
 */
import { describe, it, expect } from 'vitest';
import { playTurnLLMOutputSchema } from '@/lib/api/schemas/adventure.schemas';

describe('playTurnLLMOutputSchema', () => {
  it('accepts narration with inline markers', () => {
    const result = playTurnLLMOutputSchema.safeParse({
      narration: 'Du siehst das [[geheimnisvolles_tagebuch|alte Tagebuch]] auf dem Tisch.',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.narration).toContain('[[geheimnisvolles_tagebuch|alte Tagebuch]]');
    }
  });

  it('strips legacy mentionedLocations field if provider still emits it', () => {
    const result = playTurnLLMOutputSchema.safeParse({
      narration: 'Plain.',
      mentionedLocations: ['castle_far_away'],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as { mentionedLocations?: unknown }).mentionedLocations).toBeUndefined();
    }
  });

  it('tolerates legacy mentionedEntities field (silently ignored, parse succeeds)', () => {
    const result = playTurnLLMOutputSchema.safeParse({
      narration: 'Plain.',
      mentionedEntities: ['legacy_id'],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as { mentionedEntities?: unknown }).mentionedEntities).toBeUndefined();
    }
  });

  it('rejects missing narration', () => {
    const result = playTurnLLMOutputSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});
