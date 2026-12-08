import { describe, it, expect } from 'vitest';
import { ExtractVoicePhraseUseCase } from '@/usecases/ai-usecases/voice/extract-voice-phrase.usecase';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

describe('ExtractVoicePhraseUseCase', () => {
  const mkChar = (entityId: string, partial: Partial<CharacterDetail> = {}): CharacterDetail => ({
    entityId,
    name: 'Test',
    ...partial,
  });

  it('has the correct useCase identifier', () => {
    const uc = new ExtractVoicePhraseUseCase();
    expect(uc.useCase).toBe('extract-character-voice-phrase');
  });

  it('parses a valid LLM JSON output', () => {
    const uc = new ExtractVoicePhraseUseCase();
    const inputs = [
      mkChar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', { name: 'Siggi' }),
      mkChar('bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb', { name: 'Finkador' }),
    ];
    const output = JSON.stringify({
      phrases: [
        { entityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', phrase: 'kleine, neugierige Katze' },
        { entityId: 'bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb', phrase: 'ruhige, weise Schnecke' },
      ],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(output, inputs);
    expect(parsed.phrases).toHaveLength(2);
    expect(parsed.phrases[0].phrase).toBe('kleine, neugierige Katze');
  });

  it('strips markdown fences before parsing', () => {
    const uc = new ExtractVoicePhraseUseCase();
    const inputs = [mkChar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')];
    const wrapped = '```json\n' + JSON.stringify({
      phrases: [
        { entityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', phrase: 'small, curious cat' },
      ],
    }) + '\n```';
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(wrapped, inputs);
    expect(parsed.phrases).toHaveLength(1);
    expect(parsed.phrases[0].phrase).toBe('small, curious cat');
  });

  it('drops phrases for entityIds that were not requested', () => {
    const uc = new ExtractVoicePhraseUseCase();
    const inputs = [mkChar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')];
    const output = JSON.stringify({
      phrases: [
        { entityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', phrase: 'kleine Katze' },
        { entityId: 'cccccccc-cccc-4ccc-accc-cccccccccccc', phrase: 'unknown entity' },
      ],
    });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(output, inputs);
    expect(parsed.phrases).toHaveLength(1);
    expect(parsed.phrases[0].entityId).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  });

  it('throws on invalid JSON', () => {
    const uc = new ExtractVoicePhraseUseCase();
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate('not json {{', []);
    }).toThrow(/invalid JSON/i);
  });

  it('throws on schema violation (phrase too long)', () => {
    const uc = new ExtractVoicePhraseUseCase();
    const inputs = [mkChar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')];
    const tooLong = 'a'.repeat(80);
    const output = JSON.stringify({
      phrases: [{ entityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', phrase: tooLong }],
    });
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(output, inputs);
    }).toThrow(/schema validation failed/i);
  });

  it('throws on schema violation (empty phrase)', () => {
    const uc = new ExtractVoicePhraseUseCase();
    const inputs = [mkChar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')];
    const output = JSON.stringify({
      phrases: [{ entityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', phrase: '' }],
    });
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(output, inputs);
    }).toThrow(/schema validation failed/i);
  });

  it('throws on schema violation (non-uuid entityId)', () => {
    const uc = new ExtractVoicePhraseUseCase();
    const inputs = [mkChar('not-a-uuid')];
    const output = JSON.stringify({
      phrases: [{ entityId: 'not-a-uuid', phrase: 'small cat' }],
    });
    expect(() => {
      // @ts-expect-error — accessing private for test
      uc.parseAndValidate(output, inputs);
    }).toThrow(/schema validation failed/i);
  });

  it('accepts an empty phrases array', () => {
    const uc = new ExtractVoicePhraseUseCase();
    const output = JSON.stringify({ phrases: [] });
    // @ts-expect-error — accessing private for test
    const parsed = uc.parseAndValidate(output, []);
    expect(parsed.phrases).toEqual([]);
  });
});
