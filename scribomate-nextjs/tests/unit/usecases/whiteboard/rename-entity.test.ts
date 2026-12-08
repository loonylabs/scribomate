/**
 * RenameEntityUseCase Unit Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@loonylabs/llm-middleware', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@loonylabs/llm-middleware')>();
  return {
    ...actual,
    BaseAIUseCase: class {
      modelConfig = { name: 'test-model' };
      async execute() {
        return {};
      }
    },
  };
});

vi.mock('@/shared/config/models.config', () => ({
  getModelConfig: vi.fn(() => ({ name: 'test-model', baseUrl: 'https://test.api', temperature: 0.2 })),
}));

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() => Promise.resolve({})),
  getCostCalculatorCached: vi.fn(() =>
    Promise.resolve({
      calculateLLMCost: vi.fn(() => Promise.resolve({ totalCostDollars: 0.001 })),
    }),
  ),
}));

import { RenameEntityUseCase } from '@/usecases/ai-usecases/whiteboard/rename-entity.usecase';

describe('RenameEntityUseCase', () => {
  let uc: RenameEntityUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    uc = new RenameEntityUseCase();
  });

  describe('execute validation', () => {
    it('rejects empty proseFields', async () => {
      await expect(
        uc.execute({
          prompt: { oldName: 'A', newName: 'B', entityType: 'mainCharacter', proseFields: {} },
          bookLanguage: 'de',
          model: 'test-model',
        }),
      ).rejects.toThrow(/at least one entry/);
    });

    it('rejects identical names', async () => {
      await expect(
        uc.execute({
          prompt: { oldName: 'A', newName: 'A', entityType: 'mainCharacter', proseFields: { k: 'x' } },
          bookLanguage: 'de',
          model: 'test-model',
        }),
      ).rejects.toThrow(/must differ/);
    });

    it('rejects missing names', async () => {
      await expect(
        uc.execute({
          prompt: { oldName: '', newName: 'B', entityType: 'mainCharacter', proseFields: { k: 'x' } },
          bookLanguage: 'de',
          model: 'test-model',
        }),
      ).rejects.toThrow(/required/);
    });
  });

  describe('createResult', () => {
    function seed(uc: RenameEntityUseCase, proseFields: Record<string, string>) {
      // Mirror what execute() stores before the LLM call
      (uc as any)._currentLocale = 'de';
      (uc as any)._currentInput = {
        oldName: 'Spindeldürr',
        newName: 'Schuster',
        entityType: 'mainCharacter',
        proseFields,
      };
    }

    it('parses a valid JSON response with all input keys', () => {
      seed(uc, { 'concept.premise': 'Herr Spindeldürr geht spazieren.' });
      const response = JSON.stringify({
        proseFields: { 'concept.premise': 'Herr Schuster geht spazieren.' },
      });

      const result = (uc as any).createResult(response, 'used-prompt');
      expect(result.proseFields['concept.premise']).toBe('Herr Schuster geht spazieren.');
    });

    it('strips markdown code fences', () => {
      seed(uc, { a: 'Alt-Text' });
      const response = '```json\n{"proseFields":{"a":"Neu-Text"}}\n```';
      const result = (uc as any).createResult(response, '');
      expect(result.proseFields.a).toBe('Neu-Text');
    });

    it('drops unknown keys from the response', () => {
      seed(uc, { a: 'x' });
      const response = JSON.stringify({ proseFields: { a: 'y', rogue: 'z' } });
      const result = (uc as any).createResult(response, '');
      expect(result.proseFields).toEqual({ a: 'y' });
    });

    it('throws when required keys are missing', () => {
      seed(uc, { a: 'x', b: 'y' });
      const response = JSON.stringify({ proseFields: { a: 'y' } });
      expect(() => (uc as any).createResult(response, '')).toThrow(/missing=\[b\]/);
    });

    it('throws when a key returns an empty string', () => {
      seed(uc, { a: 'x' });
      const response = JSON.stringify({ proseFields: { a: '' } });
      expect(() => (uc as any).createResult(response, '')).toThrow(/invalid=\[a\]/);
    });

    it('throws on invalid JSON', () => {
      seed(uc, { a: 'x' });
      expect(() => (uc as any).createResult('not json', '')).toThrow(/Failed to parse/);
    });

    it('throws when proseFields object is missing', () => {
      seed(uc, { a: 'x' });
      const response = JSON.stringify({ other: {} });
      expect(() => (uc as any).createResult(response, '')).toThrow(/missing proseFields/);
    });
  });
});
