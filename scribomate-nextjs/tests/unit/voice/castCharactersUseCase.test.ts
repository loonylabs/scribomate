import { describe, it, expect } from 'vitest';
import { CastCharactersUseCase } from '@/usecases/ai-usecases/voice/cast-characters.usecase';
import { MALE_VOICES, FEMALE_VOICES } from '@/lib/voice/voicePool';
import { ELEVENLABS_NAME_TO_ID } from '@/lib/voice/adminProviderVoices';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

/**
 * ElevenLabs v3 cast: the LLM picks catalog voice NAMES (e.g. 'E1 warm (m)');
 * the UseCase maps each name to its opaque ElevenLabs voice id and enforces the
 * gender pool (ids). Assertions therefore compare against mapped ids / pools.
 */

const id = (name: string): string => ELEVENLABS_NAME_TO_ID[name.toLowerCase()];

describe('CastCharactersUseCase', () => {
  it('has the correct useCase identifier', () => {
    const uc = new CastCharactersUseCase();
    expect(uc.useCase).toBe('cast-book-characters');
  });

  it('parses a valid LLM JSON output and maps voice names → ElevenLabs ids', () => {
    const uc = new CastCharactersUseCase();
    const output = JSON.stringify({
      narrator: { voiceName: 'E1 warm (m)', reasoning: 'Neutral 3rd-person narrator.' },
      characters: [
        { name: 'Turbosahne', aliases: ['Turbo', 'der Frosch'], voiceName: 'O1 weise (m)', reasoning: 'Deep male voice.' },
      ],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(output, null);
    expect(parsed.characters).toHaveLength(1);
    expect(parsed.characters[0].aliases).toEqual(['Turbo', 'der Frosch']);
    expect(parsed.narrator?.voiceName).toBe(id('E1 warm (m)'));
    expect(parsed.characters[0].voiceName).toBe(id('O1 weise (m)'));
  });

  it('strips narrator suggestion when currentNarratorVoice is already set', () => {
    const uc = new CastCharactersUseCase();
    const output = JSON.stringify({
      narrator: { voiceName: 'O1 weise (m)', reasoning: 'Should be ignored.' },
      characters: [{ name: 'X', aliases: [], voiceName: 'E3 markant (m)', reasoning: 'Playful male.' }],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(output, id('E1 warm (m)'));
    expect(parsed.narrator).toBeUndefined();
    expect(parsed.characters).toHaveLength(1);
  });

  it('strips markdown fences before parsing', () => {
    const uc = new CastCharactersUseCase();
    const wrapped = '```json\n' + JSON.stringify({
      characters: [{ name: 'X', aliases: [], voiceName: 'E2 edel (w)', reasoning: 'Calm female.' }],
    }) + '\n```';
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(wrapped, null);
    expect(parsed.characters).toHaveLength(1);
  });

  it('throws on invalid JSON', () => {
    const uc = new CastCharactersUseCase();
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate('not json {{', null);
    }).toThrow(/invalid JSON/i);
  });

  it('remaps an unresolvable voice name onto the gender pool (open schema, no throw)', () => {
    const uc = new CastCharactersUseCase();
    const inputChars = [{ name: 'X', gender: 'male' } as CharacterDetail];
    const bad = JSON.stringify({
      characters: [{ name: 'X', aliases: [], voiceName: 'NonExistentVoice', reasoning: 'Bad.' }],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(bad, null, inputChars, []);
    expect(MALE_VOICES).toContain(parsed.characters[0].voiceName);
  });

  it('throws when neither characters nor narrator are returned', () => {
    const uc = new CastCharactersUseCase();
    const empty = JSON.stringify({ characters: [] });
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(empty, null);
    }).toThrow(/empty result/i);
  });

  it('accepts an empty character list when narrator is assigned', () => {
    const uc = new CastCharactersUseCase();
    const narratorOnly = JSON.stringify({
      narrator: { voiceName: 'E1 warm (m)', reasoning: 'Standard narrator.' },
      characters: [],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(narratorOnly, null);
    expect(parsed.narrator).toBeDefined();
    expect(parsed.characters).toEqual([]);
  });

  // =========================================================================
  // Gender-pool enforcement (defense-in-depth remap) — ElevenLabs pools.
  // =========================================================================

  describe('gender-pool enforcement', () => {
    function mkChar(partial: Partial<CharacterDetail>): CharacterDetail {
      return { name: 'X', ...partial };
    }

    it('remaps a male character that received a female voice onto the male pool', () => {
      const uc = new CastCharactersUseCase();
      const inputChars = [mkChar({ name: 'Alex', gender: 'male' })];
      const output = JSON.stringify({
        characters: [{ name: 'Alex', aliases: [], voiceName: 'E1 warm (w)', reasoning: 'Female voice.' }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, []);
      expect(MALE_VOICES).toContain(parsed.characters[0].voiceName);
      expect(parsed.characters[0].reasoning).toMatch(/auto-remapped/);
    });

    it('remaps a female character that received a male voice onto the female pool', () => {
      const uc = new CastCharactersUseCase();
      const inputChars = [mkChar({ name: 'Ari', gender: 'female' })];
      const output = JSON.stringify({
        characters: [{ name: 'Ari', aliases: [], voiceName: 'O1 weise (m)', reasoning: 'Male voice.' }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, []);
      expect(FEMALE_VOICES).toContain(parsed.characters[0].voiceName);
    });

    it('keeps the voice when it is already in the correct pool', () => {
      const uc = new CastCharactersUseCase();
      const inputChars = [mkChar({ name: 'Turbosahne', gender: 'male' })];
      const output = JSON.stringify({
        characters: [{ name: 'Turbosahne', aliases: [], voiceName: 'O1 weise (m)', reasoning: 'Firm male.' }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, []);
      expect(parsed.characters[0].voiceName).toBe(id('O1 weise (m)'));
      expect(parsed.characters[0].reasoning).not.toMatch(/auto-remapped/);
    });

    it('does not constrain nonbinary or unknown gender (resolvable names stay)', () => {
      const uc = new CastCharactersUseCase();
      const inputChars = [
        mkChar({ name: 'Alex', gender: 'nonbinary' }),
        mkChar({ name: 'Sam', gender: 'unknown' }),
      ];
      const output = JSON.stringify({
        characters: [
          { name: 'Alex', aliases: [], voiceName: 'E1 warm (m)', reasoning: 'Warm.' },
          { name: 'Sam', aliases: [], voiceName: 'JU1 lebhaft (w)', reasoning: 'Clear.' },
        ],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, []);
      expect(parsed.characters[0].voiceName).toBe(id('E1 warm (m)'));
      expect(parsed.characters[1].voiceName).toBe(id('JU1 lebhaft (w)'));
    });

    it('prefers unreserved pool voices when remapping', () => {
      const uc = new CastCharactersUseCase();
      const inputChars = [mkChar({ name: 'Alex', gender: 'male' })];
      // Reserve one male voice — leaves at least one unreserved for Alex.
      const reserved = [MALE_VOICES[0]];
      const output = JSON.stringify({
        characters: [{ name: 'Alex', aliases: [], voiceName: 'E1 warm (w)', reasoning: 'Wrong gender.' }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, reserved);
      const unreservedMale = MALE_VOICES.filter((v) => !reserved.includes(v));
      expect(unreservedMale).toContain(parsed.characters[0].voiceName);
    });

    it('falls back to a reserved pool voice as last resort', () => {
      const uc = new CastCharactersUseCase();
      const inputChars = [mkChar({ name: 'Alex', gender: 'male' })];
      const reserved = [...MALE_VOICES]; // pool exhausted
      const output = JSON.stringify({
        characters: [{ name: 'Alex', aliases: [], voiceName: 'E1 warm (w)', reasoning: 'Wrong gender.' }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, reserved);
      expect(MALE_VOICES).toContain(parsed.characters[0].voiceName);
    });

    it('does not double-use voices across multiple remapped characters', () => {
      const uc = new CastCharactersUseCase();
      const inputChars = [
        mkChar({ name: 'A', gender: 'male' }),
        mkChar({ name: 'B', gender: 'male' }),
      ];
      const output = JSON.stringify({
        characters: [
          { name: 'A', aliases: [], voiceName: 'E1 warm (w)', reasoning: 'Wrong.' },
          { name: 'B', aliases: [], voiceName: 'E2 edel (w)', reasoning: 'Wrong.' },
        ],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, []);
      expect(parsed.characters[0].voiceName).not.toBe(parsed.characters[1].voiceName);
      expect(MALE_VOICES).toContain(parsed.characters[0].voiceName);
      expect(MALE_VOICES).toContain(parsed.characters[1].voiceName);
    });

    it('keeps a resolvable voice for characters not in the input list', () => {
      const uc = new CastCharactersUseCase();
      const inputChars: CharacterDetail[] = [];
      const output = JSON.stringify({
        characters: [{ name: 'Phantom', aliases: [], voiceName: 'E1 warm (w)', reasoning: 'Unknown at cast time.' }],
      });
      // @ts-expect-error — accessing private for test
      const parsed = uc.parseAndValidate(output, null, inputChars, []);
      expect(parsed.characters[0].voiceName).toBe(id('E1 warm (w)'));
    });
  });
});
