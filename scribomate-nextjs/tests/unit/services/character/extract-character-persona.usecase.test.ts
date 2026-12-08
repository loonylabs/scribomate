/**
 * Tests for ExtractCharacterPersonaUseCase — schema-split persona extraction.
 *
 * Bohren-Tests: reproduce realistic LLM-output failure modes and assert
 * the UseCase fails clearly OR strips suspect data, never silently
 * corrupting the persistence path.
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

// Mock the LLM provider chain — we want to control what the LLM "returns".
// ScribomateBaseAIUseCase.execute calls into LLMProvider.callLLM which we
// replace with a deterministic stub. The cleanest hook is to mock the whole
// base class's execute() to return our chosen content.
const llmStub = vi.fn();
vi.mock('@/usecases/ai-usecases/base/scribomate-base-ai.usecase', async () => {
  const actual = await vi.importActual<typeof import('@/usecases/ai-usecases/base/scribomate-base-ai.usecase')>(
    '@/usecases/ai-usecases/base/scribomate-base-ai.usecase',
  );
  return {
    ...actual,
    ScribomateBaseAIUseCase: class StubBase {
      modelConfig = { name: 'test-model' };
      readonly useCase: string = 'extract-character-persona';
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

import { ExtractCharacterPersonaUseCase } from '@/usecases/ai-usecases/character/extract-character-persona.usecase';
import type { ExtractCharacterPersonaPromptInput } from '@/lib/api/schemas/character.schemas';

const useCase = new ExtractCharacterPersonaUseCase();

function baseInput(overrides: Partial<ExtractCharacterPersonaPromptInput> = {}): ExtractCharacterPersonaPromptInput {
  return {
    storyTitle: 'Krümels Abenteuer',
    premise: 'Eine kleine Maus findet einen Schatz.',
    sections: [],
    supportingCharacters: [],
    existingCharacters: [],
    source: 'whiteboard',
    ...overrides,
  };
}

beforeEach(() => {
  llmStub.mockReset();
});

describe('ExtractCharacterPersonaUseCase — schema validation (BOHREN)', () => {
  it('rejects empty characters array (LLM emitted {characters: []})', async () => {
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

  it('rejects malformed JSON (LLM returned non-JSON garbage)', async () => {
    llmStub.mockResolvedValueOnce('Sure, here is the JSON: {bad');
    await expect(
      useCase.execute({
        prompt: '',
        promptInput: baseInput(),
        model: 'test-model',
        bookLanguage: 'de',
      }),
    ).rejects.toThrow(/invalid JSON response/i);
  });

  it('strips markdown code fences before parsing', async () => {
    llmStub.mockResolvedValueOnce('```json\n{"characters":[{"name":"K","traits":["t"]}]}\n```');
    const result = await useCase.execute({
      prompt: '',
      promptInput: baseInput(),
      model: 'test-model',
      bookLanguage: 'de',
    });
    expect(result.parsed.characters).toHaveLength(1);
    expect(result.parsed.characters[0].name).toBe('K');
  });

  it('rejects traits that are non-string (e.g. array of objects)', async () => {
    llmStub.mockResolvedValueOnce(
      JSON.stringify({ characters: [{ name: 'K', traits: [{ trait: 'X' }] }] }),
    );
    await expect(
      useCase.execute({
        prompt: '',
        promptInput: baseInput(),
        model: 'test-model',
        bookLanguage: 'de',
      }),
    ).rejects.toThrow(/schema validation failed/i);
  });
});

describe('ExtractCharacterPersonaUseCase — character limits + tolerance (BOHREN)', () => {
  it('truncates LLM output to max 5 characters (defense against runaway extracts)', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({
      name: `C${i}`,
      traits: ['t'],
    }));
    llmStub.mockResolvedValueOnce(JSON.stringify({ characters: ten }));
    const result = await useCase.execute({
      prompt: '',
      promptInput: baseInput(),
      model: 'test-model',
      bookLanguage: 'de',
    });
    expect(result.parsed.characters).toHaveLength(5);
    expect(result.parsed.characters.map((c) => c.name)).toEqual(['C0', 'C1', 'C2', 'C3', 'C4']);
  });

  // BOHREN: LLM may emit visual fields in persona output despite system-prompt
  // instructions — passthrough must tolerate them without crashing, but the
  // route's domainPersistence (using upsertCharacterPersonaData) only consumes
  // the structured persona-domain fields. So visual passthrough noise is
  // harmless at the persistence boundary.
  it('TOLERATES visual fields in LLM output (passthrough, no crash)', async () => {
    llmStub.mockResolvedValueOnce(
      JSON.stringify({
        characters: [
          {
            name: 'K',
            traits: ['gerissen'],
            // ↓ LLM hallucinated visual fields despite system-prompt
            appearance: 'small mouse',
            bodyType: 'petite',
            visualDescriptionPrompt: 'image-prompt',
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
    // Persona-domain fields surfaced.
    expect(result.parsed.characters[0].traits).toEqual(['gerissen']);
    // Passthrough noise is on the object but the route ignores it —
    // upsertCharacterPersonaData only reads `traits` + `speakingStyle`.
    // We don't fail the schema here, but we want this regression-guard:
    // the route should not surface visual fields as if they were persona.
    const c = result.parsed.characters[0] as Record<string, unknown>;
    expect(c.appearance).toBe('small mouse');  // passthrough preserved
    expect(c.traits).toEqual(['gerissen']);
  });
});

describe('ExtractCharacterPersonaUseCase — happy paths', () => {
  it('parses a typical valid LLM response with all fields', async () => {
    llmStub.mockResolvedValueOnce(
      JSON.stringify({
        characters: [
          {
            name: 'Krümel',
            description: 'Eine kleine, gerissene Maus mit listigen Augen.',
            traits: ['gerissen', 'mutig', 'vorausschauend'],
            speakingStyle: 'lebhaft, spitzbübisch',
            gender: 'female',
            species: 'Maus',
            age: '3',
            role: 'Hauptcharakter',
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
    const c = result.parsed.characters[0];
    expect(c.name).toBe('Krümel');
    expect(c.traits).toEqual(['gerissen', 'mutig', 'vorausschauend']);
    expect(c.speakingStyle).toBe('lebhaft, spitzbübisch');
    expect(c.description).toContain('listigen Augen');
    expect(c.gender).toBe('female');
    expect(c.isProtagonist).toBe(true);
  });

  it('handles minimal output (only name + traits)', async () => {
    llmStub.mockResolvedValueOnce(
      JSON.stringify({ characters: [{ name: 'K', traits: ['neugierig'] }] }),
    );
    const result = await useCase.execute({
      prompt: '',
      promptInput: baseInput(),
      model: 'test-model',
      bookLanguage: 'de',
    });
    expect(result.parsed.characters[0].name).toBe('K');
    expect(result.parsed.characters[0].traits).toEqual(['neugierig']);
    expect(result.parsed.characters[0].description).toBeUndefined();
    expect(result.parsed.characters[0].speakingStyle).toBeUndefined();
  });
});
