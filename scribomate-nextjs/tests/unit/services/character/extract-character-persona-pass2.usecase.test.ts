/**
 * Tests for ExtractCharacterPersonaPass2UseCase — the Persona-refine pass
 * that runs in the Export-Studio character-extraction pipeline AFTER the
 * Visual-extract has identified the full cast.
 *
 * These tests exercise schema validation + the prompt-builder contract:
 *   1. Output shape is validated against the same schema as Pass-1
 *      (`extractCharacterPersonaLLMResultSchema`).
 *   2. The user prompt MUST include the full UNIFIED CAST + the EXISTING
 *      PERSONA block; absence of either is a contract bug.
 *   3. The system prompt enforces the union-add traits rule and the
 *      identity-immutable rule.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const llmStub = vi.fn();
const capturedPrompts: string[] = [];

vi.mock('@/usecases/ai-usecases/base/scribomate-base-ai.usecase', async () => {
  const actual = await vi.importActual<typeof import('@/usecases/ai-usecases/base/scribomate-base-ai.usecase')>(
    '@/usecases/ai-usecases/base/scribomate-base-ai.usecase',
  );
  return {
    ...actual,
    ScribomateBaseAIUseCase: class StubBase {
      modelConfig = { name: 'test-model' };
      readonly useCase: string = 'extract-character-persona-pass2';
      protected get systemMessage(): string { return ''; }
      protected getUserTemplate() { return (p: string) => p; }
      protected createResult(content: string, usedPrompt: string) {
        return {
          parsed: { characters: [] },
          generatedContent: content,
          model: 'test-model',
          usedPrompt,
        };
      }
      async execute(req: { prompt: string }) {
        capturedPrompts.push(req.prompt);
        const content = await llmStub(req.prompt);
        return {
          parsed: { characters: [] },
          generatedContent: content,
          model: 'test-model',
          usedPrompt: req.prompt,
          inputTokens: 100,
          outputTokens: 200,
          provider: 'mock',
        };
      }
    },
  };
});

import { ExtractCharacterPersonaPass2UseCase } from '@/usecases/ai-usecases/character/extract-character-persona-pass2.usecase';
import type {
  ExtractCharacterPersonaPass2PromptInput,
} from '@/usecases/ai-usecases/character/extract-character-persona-pass2.usecase';

const useCase = new ExtractCharacterPersonaPass2UseCase();

function baseInput(
  overrides: Partial<ExtractCharacterPersonaPass2PromptInput> = {},
): ExtractCharacterPersonaPass2PromptInput {
  return {
    storyTitle: 'Zibbo und das Flüstern der Stille',
    premise: 'Eine wilde Maus trifft einen weisen Fuchs.',
    sections: [
      { title: 'Section 1', content: 'Zibbo flitzte durch den Lichterwald.' },
      { title: 'Section 2', content: 'Frau Flink schrie empört.' },
    ],
    unifiedCharacters: [
      { name: 'Zibbo', gender: 'male', species: 'Maus' },
      { name: 'Elian', gender: 'male', species: 'Fuchs' },
      { name: 'Frau Flink', gender: 'female', species: 'Eichhörnchen' },
    ],
    existingCharactersWithPersona: [
      {
        name: 'Zibbo',
        traits: ['hyperaktiv', 'impulsiv'],
        speakingStyle: 'Hastig und nervös.',
        description: 'Eine rastlose Maus.',
        gender: 'male',
        species: 'Maus',
        isProtagonist: true,
      },
      {
        name: 'Elian',
        traits: ['ruhig', 'besonnen'],
        description: 'Ein weiser Fuchs.',
        gender: 'male',
        species: 'Fuchs',
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  llmStub.mockReset();
  capturedPrompts.length = 0;
});

describe('ExtractCharacterPersonaPass2UseCase — prompt builder contract', () => {
  it('user prompt lists every UNIFIED CAST entry (incl. brand-new characters)', async () => {
    llmStub.mockResolvedValueOnce(
      JSON.stringify({
        characters: [
          { name: 'Zibbo', traits: ['hyperaktiv'], description: 'x', isProtagonist: true },
          { name: 'Elian', traits: ['ruhig'], description: 'y', isProtagonist: false },
          { name: 'Frau Flink', traits: ['empört'], description: 'z', isProtagonist: false },
        ],
      }),
    );
    await useCase.execute({
      prompt: '',
      promptInput: baseInput(),
      model: 'test-model',
      bookLanguage: 'de',
    });
    const prompt = capturedPrompts[0];
    expect(prompt).toMatch(/UNIFIED CAST/);
    expect(prompt).toMatch(/- Zibbo \(gender: male, species: Maus\)/);
    expect(prompt).toMatch(/- Elian \(gender: male, species: Fuchs\)/);
    expect(prompt).toMatch(/- Frau Flink \(gender: female, species: Eichhörnchen\)/);
  });

  it('user prompt surfaces EXISTING PERSONA with traits/speakingStyle/identity', async () => {
    llmStub.mockResolvedValueOnce(JSON.stringify({ characters: [{ name: 'Zibbo', traits: ['hyperaktiv'] }] }));
    await useCase.execute({
      prompt: '',
      promptInput: baseInput(),
      model: 'test-model',
      bookLanguage: 'de',
    });
    const prompt = capturedPrompts[0];
    expect(prompt).toMatch(/EXISTING PERSONA/);
    expect(prompt).toMatch(/- Zibbo \| gender: male \| species: Maus \| isProtagonist: true \| traits: \[hyperaktiv, impulsiv\]/);
    expect(prompt).toMatch(/speakingStyle: Hastig und nervös\./);
  });

  it('handles all-new cast (no Pass-1 persona) — prompt says EXISTING PERSONA: (none)', async () => {
    llmStub.mockResolvedValueOnce(JSON.stringify({ characters: [{ name: 'Zibbo', traits: ['x'] }] }));
    await useCase.execute({
      prompt: '',
      promptInput: baseInput({ existingCharactersWithPersona: [] }),
      model: 'test-model',
      bookLanguage: 'de',
    });
    expect(capturedPrompts[0]).toMatch(/EXISTING PERSONA: \(none/);
  });

  it('writes traits/description in book-language hint matching bookLanguage', async () => {
    llmStub.mockResolvedValueOnce(JSON.stringify({ characters: [{ name: 'Zibbo', traits: ['x'] }] }));
    await useCase.execute({
      prompt: '',
      promptInput: baseInput(),
      model: 'test-model',
      bookLanguage: 'de',
    });
    expect(capturedPrompts[0]).toMatch(/Book language: German \(Deutsch\)/);
  });
});

describe('ExtractCharacterPersonaPass2UseCase — schema validation', () => {
  it('accepts a refined-only output (existing characters refined, no new ones)', async () => {
    llmStub.mockResolvedValueOnce(
      JSON.stringify({
        characters: [
          {
            name: 'Zibbo',
            traits: ['hyperaktiv', 'impulsiv', 'lernwillig'],
            speakingStyle: 'Hastig, aber etwas ruhiger geworden.',
            description: 'Eine Maus auf dem Weg zur inneren Ruhe.',
            isProtagonist: true,
          },
        ],
      }),
    );
    const result = await useCase.execute({
      prompt: '',
      promptInput: baseInput(),
      model: 'test-model',
      bookLanguage: 'de',
    });
    expect(result.parsed.characters).toHaveLength(1);
    expect(result.parsed.characters[0].name).toBe('Zibbo');
    expect(result.parsed.characters[0].traits).toContain('lernwillig');
  });

  it('rejects empty characters array (LLM dropped the cast)', async () => {
    llmStub.mockResolvedValueOnce(JSON.stringify({ characters: [] }));
    await expect(
      useCase.execute({
        prompt: '',
        promptInput: baseInput(),
        model: 'test-model',
        bookLanguage: 'de',
      }),
    ).rejects.toThrow(/schema validation failed/i);
  });

  it('rejects malformed JSON', async () => {
    llmStub.mockResolvedValueOnce('here you go: {oops');
    await expect(
      useCase.execute({
        prompt: '',
        promptInput: baseInput(),
        model: 'test-model',
        bookLanguage: 'de',
      }),
    ).rejects.toThrow(/invalid JSON/);
  });
});
