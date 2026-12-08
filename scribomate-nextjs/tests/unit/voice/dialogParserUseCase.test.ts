import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ParseDialogUseCase, ParseDialogError } from '@/usecases/ai-usecases/voice/dialog-parser.usecase';

/**
 * Pure unit tests for ParseDialogUseCase — validate JSON parsing + schema
 * enforcement without hitting the LLM.
 *
 * Rewritten 2026-05-31 (ElevenLabs v3): the parser no longer emits per-segment
 * stylePrompts/tonal tokens. Each segment is `{ turns: [...] }`; each turn may
 * carry an enriched `ttsText` (verbatim text + inline audio tags) and an open
 * `suggestedTags` badge list.
 */

describe('ParseDialogUseCase', () => {
  it('has the correct useCase identifier', () => {
    const uc = new ParseDialogUseCase();
    expect(uc.useCase).toBe('parse-dialog');
  });

  it('parses valid LLM JSON output (turns with ttsText + tags)', () => {
    const uc = new ParseDialogUseCase();
    const sampleJson = JSON.stringify({
      speakers: [
        { speaker: 'Narrator', isKnownEntity: false },
        { speaker: 'Siggi', isKnownEntity: false },
      ],
      segments: [
        { turns: [{ speaker: 'Narrator', text: 'The night was calm.', ttsText: 'The night was calm.', suggestedTags: [] }] },
        { turns: [{ speaker: 'Siggi', text: 'What was that?!', ttsText: '[surprised] What was that?!', suggestedTags: ['surprised'] }] },
      ],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(sampleJson);
    expect(parsed.speakers).toHaveLength(2);
    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[1].turns[0].ttsText).toBe('[surprised] What was that?!');
    expect(parsed.segments[1].turns[0].suggestedTags).toEqual(['surprised']);
  });

  it('defaults suggestedTags + tolerates a missing ttsText', () => {
    const uc = new ParseDialogUseCase();
    const sampleJson = JSON.stringify({
      speakers: [{ speaker: 'Narrator', isKnownEntity: false }],
      segments: [{ turns: [{ speaker: 'Narrator', text: 'It was quiet.' }] }],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(sampleJson);
    expect(parsed.segments[0].turns[0].suggestedTags).toEqual([]);
    expect(parsed.segments[0].turns[0].ttsText).toBeUndefined();
  });

  it('strips markdown fences before parsing', () => {
    const uc = new ParseDialogUseCase();
    const wrapped = '```json\n{"speakers":[{"speaker":"N","isKnownEntity":false}],"segments":[{"turns":[{"speaker":"N","text":"Hi","suggestedTags":[]}]}]}\n```';
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(wrapped);
    expect(parsed.speakers[0].speaker).toBe('N');
  });

  it('throws on invalid JSON', () => {
    const uc = new ParseDialogUseCase();
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate('not json at all {{{');
    }).toThrow(/invalid JSON/i);
  });

  it('throws on schema violation (empty segments)', () => {
    const uc = new ParseDialogUseCase();
    const bad = JSON.stringify({
      speakers: [{ speaker: 'N', isKnownEntity: false }],
      segments: [],
    });
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(bad);
    }).toThrow();
  });

  it('throws on schema violation (empty-string audio tag)', () => {
    const uc = new ParseDialogUseCase();
    const bad = JSON.stringify({
      speakers: [{ speaker: 'N', isKnownEntity: false }],
      segments: [{ turns: [{ speaker: 'N', text: 'Hi', suggestedTags: [''] }] }],
    });
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(bad);
    }).toThrow();
  });

  it('throws on semantically empty result (all turn texts blank/whitespace)', () => {
    const uc = new ParseDialogUseCase();
    const empty = JSON.stringify({
      speakers: [{ speaker: 'N', isKnownEntity: false }],
      segments: [{ turns: [{ speaker: 'N', text: ' ', suggestedTags: [] }] }],
    });
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(empty);
    }).toThrow(/could not extract/i);
  });

  it('handles array-wrapped JSON by defaulting to schema failure', () => {
    const uc = new ParseDialogUseCase();
    const arr = JSON.stringify([{
      speakers: [{ speaker: 'N', isKnownEntity: false }],
      segments: [{ turns: [{ speaker: 'N', text: 'Hi', suggestedTags: [] }] }],
    }]);
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(arr);
    }).toThrow();
  });

  describe('strict mode — allowedSpeakers enforcement', () => {
    it('throws ParseDialogError UNKNOWN_SPEAKERS when LLM emits a speaker not in the roster', () => {
      const uc = new ParseDialogUseCase();
      const allowed = [{ name: 'Turbosahne', aliases: ['Turbo'] }];
      const output = JSON.stringify({
        speakers: [
          { speaker: 'Narrator', isKnownEntity: false },
          { speaker: 'Turbosahne', isKnownEntity: false },
          { speaker: 'Isander', isKnownEntity: false },
        ],
        segments: [{
          turns: [
            { speaker: 'Narrator', text: 'Hallo.', suggestedTags: [] },
            { speaker: 'Isander', text: 'Was soll das?', suggestedTags: [] },
          ],
        }],
      });
      try {
        // @ts-expect-error — accessing private for test
        uc.parseAndValidate(output, allowed);
        throw new Error('expected ParseDialogError to be thrown');
      } catch (e) {
        expect(e).toBeInstanceOf(ParseDialogError);
        const err = e as ParseDialogError;
        expect(err.code).toBe('UNKNOWN_SPEAKERS');
        expect(err.unknown).toContain('Isander');
      }
    });

    it('canonicalizes aliases back to the canonical name', () => {
      const uc = new ParseDialogUseCase();
      const allowed = [{ name: 'Turbosahne', aliases: ['Turbo', 'der Frosch'] }];
      const output = JSON.stringify({
        speakers: [
          { speaker: 'Narrator', isKnownEntity: false },
          { speaker: 'Turbo', isKnownEntity: false },
          { speaker: 'der Frosch', isKnownEntity: false },
        ],
        segments: [{
          turns: [
            { speaker: 'Turbo', text: 'Hey!', suggestedTags: [] },
            { speaker: 'der Frosch', text: 'Moment...', suggestedTags: [] },
          ],
        }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, allowed);
      expect(parsed.segments[0].turns.every((t: { speaker: string }) => t.speaker === 'Turbosahne')).toBe(true);
      const speakerNames = parsed.speakers.map((s: { speaker: string }) => s.speaker);
      expect(speakerNames).toContain('Narrator');
      expect(speakerNames.filter((n: string) => n === 'Turbosahne')).toHaveLength(1);
    });

    it('Narrator is always allowed even when not in the roster', () => {
      const uc = new ParseDialogUseCase();
      const allowed = [{ name: 'Turbosahne' }];
      const output = JSON.stringify({
        speakers: [
          { speaker: 'Narrator', isKnownEntity: false },
          { speaker: 'Turbosahne', isKnownEntity: false },
        ],
        segments: [{
          turns: [
            { speaker: 'Narrator', text: 'Es war Abend.', suggestedTags: [] },
            { speaker: 'Turbosahne', text: 'Hallo!', suggestedTags: [] },
          ],
        }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, allowed);
      expect(parsed.segments[0].turns[0].speaker).toBe('Narrator');
    });

    it('passes through without strictness when allowedSpeakers is undefined', () => {
      const uc = new ParseDialogUseCase();
      const output = JSON.stringify({
        speakers: [{ speaker: 'WhoeverTheLLMMadeUp', isKnownEntity: false }],
        segments: [{ turns: [{ speaker: 'WhoeverTheLLMMadeUp', text: 'Yo', suggestedTags: [] }] }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output);
      expect(parsed.speakers[0].speaker).toBe('WhoeverTheLLMMadeUp');
    });
  });

  // Regression guards for the ElevenLabs v3 prompt contract.
  describe('SYSTEM_PROMPT — ElevenLabs v3 audio-tag contract', () => {
    const dePrompt = readFileSync(
      join(__dirname, '../../../src/lib/ai/prompts/de/voice/dialog-parser.prompts.ts'),
      'utf-8',
    );
    const enPrompt = readFileSync(
      join(__dirname, '../../../src/lib/ai/prompts/en/voice/dialog-parser.prompts.ts'),
      'utf-8',
    );

    it('instructs producing a ttsText per turn', () => {
      expect(dePrompt).toContain('ttsText');
      expect(enPrompt).toContain('ttsText');
    });

    it('describes ElevenLabs v3 inline audio tags', () => {
      expect(dePrompt).toMatch(/audio tag/i);
      expect(enPrompt).toMatch(/audio tag/i);
    });

    it('enforces verbatim text preservation for offset matching', () => {
      expect(dePrompt).toMatch(/VERBATIM/);
      expect(enPrompt).toMatch(/VERBATIM/);
    });

    it('no longer references per-segment stylePrompts or tonal tokens', () => {
      expect(dePrompt).not.toContain('stylePrompt');
      expect(dePrompt).not.toContain('SHORT TONAL TOKEN');
      expect(enPrompt).not.toContain('stylePrompt');
    });

    it('OUTPUT JSON example emits ttsText + suggestedTags, not stylePrompt', () => {
      const outputBlock = dePrompt.slice(dePrompt.indexOf('OUTPUT'));
      expect(outputBlock).toContain('ttsText');
      expect(outputBlock).toContain('suggestedTags');
      expect(outputBlock).not.toContain('stylePrompt');
    });

    it('instructs first-person narration → protagonist attribution (not Narrator)', () => {
      expect(dePrompt).toMatch(/protagonist — first-person narrator/);
      expect(enPrompt).toMatch(/protagonist — first-person narrator/);
    });

    it('frames narration mode as a section-wide ALL-OR-NOTHING decision', () => {
      // Regression for the "mixed Narrator + protagonist within one section" bug:
      // the model split impersonal scene-setting to Narrator and "ich"-prose to
      // the protagonist. The prompt must forbid mixing section-wide.
      expect(dePrompt).toMatch(/ALL-OR-NOTHING/);
      expect(enPrompt).toMatch(/ALL-OR-NOTHING/);
      expect(dePrompt).toMatch(/NEVER mix "Narrator" and the protagonist/);
      expect(enPrompt).toMatch(/NEVER mix "Narrator" and the protagonist/);
    });
  });

  // The protagonist flag is plumbed from the casted roster into the prompt so
  // the model knows WHO the first-person narrator is. The strict validator must
  // still accept prose attributed to the protagonist (a valid roster name).
  describe('first-person — protagonist attribution stays valid in strict mode', () => {
    it('accepts narrative prose attributed to the flagged protagonist', () => {
      const uc = new ParseDialogUseCase();
      const allowed = [{ name: 'Mila', isProtagonist: true }, { name: 'Borian' }];
      const output = JSON.stringify({
        speakers: [
          { speaker: 'Mila', isKnownEntity: true },
          { speaker: 'Borian', isKnownEntity: true },
        ],
        segments: [{
          turns: [
            { speaker: 'Mila', text: 'Ich balancierte auf der Leiter.', suggestedTags: [] },
            { speaker: 'Borian', text: 'Pass auf!', suggestedTags: [] },
          ],
        }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, allowed);
      expect(parsed.segments[0].turns[0].speaker).toBe('Mila');
      // No phantom Narrator slot when the section is purely first-person.
      expect(parsed.speakers.map((s: { speaker: string }) => s.speaker)).not.toContain('Narrator');
    });
  });
});
