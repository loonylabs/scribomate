/**
 * ExtractThumbnailContextUseCase Unit Tests
 *
 * Pure-logic tests for createResult() (JSON parsing + clamping) and
 * formatUserMessage() (section truncation + ordering). LLM execution is
 * mocked via the standard middleware mock pattern.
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
  getModelConfig: vi.fn(() => ({
    name: 'test-model',
    baseUrl: 'https://test.api',
    temperature: 0.7,
  })),
}));

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() => Promise.resolve({})),
  getCostCalculatorCached: vi.fn(() =>
    Promise.resolve({
      calculateLLMCost: vi.fn(() => Promise.resolve({ totalCostDollars: 0.001 })),
    })
  ),
}));

import { ExtractThumbnailContextUseCase } from '@/usecases/ai-usecases/thumbnail/extract-thumbnail-context.usecase';

describe('ExtractThumbnailContextUseCase', () => {
  let useCase: ExtractThumbnailContextUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new ExtractThumbnailContextUseCase();
  });

  describe('useCase identifier', () => {
    it('declares the central useCase id for config lookup', () => {
      expect(useCase.useCase).toBe('extract-thumbnail-context');
    });
  });

  describe('createResult', () => {
    it('parses valid JSON into ThumbnailContext', () => {
      const validResponse = JSON.stringify({
        storyHook: 'A boy finds a door that should not exist',
        keyDramaticMoment: 'He opens the door and the world flips',
        emotionalArc: 'curious → terrified → brave',
        mainCharacterCore: 'a quiet boy who longs for adventure',
      });

      const result = (useCase as any).createResult(validResponse, 'test-prompt');

      expect(result.thumbnailContext).not.toBeNull();
      expect(result.thumbnailContext.storyHook).toBe('A boy finds a door that should not exist');
      expect(result.thumbnailContext.keyDramaticMoment).toBe('He opens the door and the world flips');
      expect(result.thumbnailContext.emotionalArc).toBe('curious → terrified → brave');
      expect(result.thumbnailContext.mainCharacterCore).toBe('a quiet boy who longs for adventure');
      expect(result.thumbnailContext.extractedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('handles JSON wrapped in markdown code blocks', () => {
      const wrapped = '```json\n{"storyHook":"H","keyDramaticMoment":"M","emotionalArc":"A","mainCharacterCore":"C"}\n```';

      const result = (useCase as any).createResult(wrapped, 'test-prompt');

      expect(result.thumbnailContext.storyHook).toBe('H');
      expect(result.thumbnailContext.keyDramaticMoment).toBe('M');
      expect(result.thumbnailContext.emotionalArc).toBe('A');
      expect(result.thumbnailContext.mainCharacterCore).toBe('C');
    });

    it('returns null thumbnailContext on malformed JSON (graceful fallback)', () => {
      const invalid = 'This is definitely not valid JSON {{{';

      const result = (useCase as any).createResult(invalid, 'test-prompt');

      expect(result.thumbnailContext).toBeNull();
      expect(result.generatedContent).toBe(invalid);
      expect(result.model).toBe('test-model');
      expect(result.usedPrompt).toBe('test-prompt');
    });

    it('coerces missing fields to empty strings', () => {
      const partial = JSON.stringify({ storyHook: 'only hook' });

      const result = (useCase as any).createResult(partial, 'test-prompt');

      expect(result.thumbnailContext.storyHook).toBe('only hook');
      expect(result.thumbnailContext.keyDramaticMoment).toBe('');
      expect(result.thumbnailContext.emotionalArc).toBe('');
      expect(result.thumbnailContext.mainCharacterCore).toBe('');
    });

    it('coerces non-string field values to empty strings', () => {
      const wrongTypes = JSON.stringify({
        storyHook: 'ok',
        keyDramaticMoment: 42,
        emotionalArc: null,
        mainCharacterCore: { nested: 'object' },
      });

      const result = (useCase as any).createResult(wrongTypes, 'test-prompt');

      expect(result.thumbnailContext.storyHook).toBe('ok');
      expect(result.thumbnailContext.keyDramaticMoment).toBe('');
      expect(result.thumbnailContext.emotionalArc).toBe('');
      expect(result.thumbnailContext.mainCharacterCore).toBe('');
    });

    it('clamps over-long strings to per-field max', () => {
      const longHook = 'x'.repeat(500);
      const longArc = 'a'.repeat(500);
      const response = JSON.stringify({
        storyHook: longHook,
        keyDramaticMoment: 'short',
        emotionalArc: longArc,
        mainCharacterCore: 'short',
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.thumbnailContext.storyHook.length).toBeLessThanOrEqual(140);
      expect(result.thumbnailContext.emotionalArc.length).toBeLessThanOrEqual(80);
    });

    it('trims whitespace from field values', () => {
      const padded = JSON.stringify({
        storyHook: '  hook with surrounding space  ',
        keyDramaticMoment: '\nmoment\n',
        emotionalArc: '\tarc\t',
        mainCharacterCore: ' core ',
      });

      const result = (useCase as any).createResult(padded, 'test-prompt');

      expect(result.thumbnailContext.storyHook).toBe('hook with surrounding space');
      expect(result.thumbnailContext.keyDramaticMoment).toBe('moment');
      expect(result.thumbnailContext.emotionalArc).toBe('arc');
      expect(result.thumbnailContext.mainCharacterCore).toBe('core');
    });
  });

  describe('formatUserMessage', () => {
    it('formats sections with ordering and section name', () => {
      const message = (useCase as any).formatUserMessage({
        bookTitle: 'My Book',
        sections: [
          { name: 'Chapter 1', content: 'Once upon a time...' },
          { name: 'Chapter 2', content: 'They lived happily.' },
        ],
      });

      expect(message).toContain('Book: "My Book"');
      expect(message).toContain('Section 1 — Chapter 1');
      expect(message).toContain('Once upon a time...');
      expect(message).toContain('Section 2 — Chapter 2');
      expect(message).toContain('They lived happily.');
    });

    it('truncates section content beyond the per-section cap', () => {
      const longContent = 'x'.repeat(2000);
      const message = (useCase as any).formatUserMessage({
        bookTitle: 'Long Book',
        sections: [{ name: 'C1', content: longContent }],
      });

      // SECTION_TEXT_CAP is 800 — we must not see 1200 consecutive 'x's
      expect(message).not.toContain('x'.repeat(1000));
      // But the first 800 must be intact
      expect(message).toContain('x'.repeat(800));
    });

    it('handles a single section gracefully', () => {
      const message = (useCase as any).formatUserMessage({
        bookTitle: 'Solo',
        sections: [{ name: 'Only Chapter', content: 'Hi.' }],
      });

      expect(message).toContain('Section 1 — Only Chapter');
      expect(message).toContain('Hi.');
      expect(message).not.toContain('Section 2');
    });
  });

  describe('getSystemMessage', () => {
    it('mentions all four output fields explicitly', () => {
      const sys = (useCase as any).getSystemMessage();
      expect(sys).toContain('storyHook');
      expect(sys).toContain('keyDramaticMoment');
      expect(sys).toContain('emotionalArc');
      expect(sys).toContain('mainCharacterCore');
    });

    it('instructs the model to write in the book\'s language', () => {
      const sys = (useCase as any).getSystemMessage();
      expect(sys.toLowerCase()).toContain('language');
    });
  });
});
