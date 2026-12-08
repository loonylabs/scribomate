/**
 * SuggestThumbnailTitleUseCase Unit Tests (TI02)
 *
 * Verifies the Curiosity-Gap System Prompt + the conditional story / scene
 * blocks driven by thumbnailContext + selectedSceneDescription.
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

import { SuggestThumbnailTitleUseCase } from '@/usecases/ai-usecases/thumbnail/suggest-thumbnail-title.usecase';
import type { ThumbnailContext } from '@/types/ScribomateBookData';

const sampleContext: ThumbnailContext = {
  storyHook: 'A boy finds a door that should not exist',
  keyDramaticMoment: 'He opens the door and the world flips',
  emotionalArc: 'curious → terrified → brave',
  mainCharacterCore: 'a quiet boy who longs for adventure',
  extractedAt: '2026-04-26T10:00:00.000Z',
};

describe('SuggestThumbnailTitleUseCase — Curiosity Gap Prompt', () => {
  let useCase: SuggestThumbnailTitleUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new SuggestThumbnailTitleUseCase();
  });

  describe('System Prompt baseline', () => {
    it('always mentions the Curiosity Gap principle', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).toContain('Curiosity Gap');
      expect(sys.toLowerCase()).toContain('does not describe');
      expect(sys).toContain('unanswered question');
    });

    it('contains BAD/GOOD examples for Curiosity Gap orientation', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).toContain('BAD');
      expect(sys).toContain('GOOD');
    });

    it('asks for exactly 3 suggestions in JSON shape', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).toContain('exactly 3');
      expect(sys).toContain('"suggestions"');
    });

    it('caps suggestions at 40 characters', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).toContain('40 characters');
    });
  });

  describe('Story context block', () => {
    it('includes storyHook + keyDramaticMoment when thumbnailContext is provided', () => {
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'My Book', thumbnailContext: sampleContext },
      });
      expect(sys).toContain('STORY CONTEXT');
      expect(sys).toContain('A boy finds a door that should not exist');
      expect(sys).toContain('He opens the door and the world flips');
      expect(sys).toContain('curious → terrified → brave');
      expect(sys).toContain('a quiet boy who longs for adventure');
    });

    it('omits the story block entirely when thumbnailContext is null', () => {
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'My Book', thumbnailContext: null },
      });
      expect(sys).not.toContain('STORY CONTEXT');
    });

    it('omits the story block when thumbnailContext is undefined (backwards compat)', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'My Book' } });
      expect(sys).not.toContain('STORY CONTEXT');
    });

    it('omits the story block when storyHook is empty (parse fallback case)', () => {
      const empty: ThumbnailContext = {
        storyHook: '',
        keyDramaticMoment: '',
        emotionalArc: '',
        mainCharacterCore: '',
        extractedAt: '2026-04-26T10:00:00.000Z',
      };
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'My Book', thumbnailContext: empty },
      });
      expect(sys).not.toContain('STORY CONTEXT');
    });

    it('skips per-line when an individual context field is empty', () => {
      const partial: ThumbnailContext = {
        storyHook: 'only hook',
        keyDramaticMoment: '',
        emotionalArc: '',
        mainCharacterCore: '',
        extractedAt: '2026-04-26T10:00:00.000Z',
      };
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'My Book', thumbnailContext: partial },
      });
      expect(sys).toContain('only hook');
      expect(sys).not.toContain('Key Dramatic Moment');
      expect(sys).not.toContain('Emotional Arc');
      expect(sys).not.toContain('Main Character');
    });
  });

  describe('Scene-coordination block (Compose flow)', () => {
    it('includes the scene block when selectedSceneDescription is provided', () => {
      const sys = (useCase as any).getSystemMessage({
        prompt: {
          bookTitle: 'My Book',
          selectedSceneDescription: 'A young boy stands at a glowing door in a misty forest',
        },
      });
      expect(sys).toContain('THUMBNAIL IMAGE SHOWS');
      expect(sys).toContain('glowing door');
      expect(sys).toContain('must NOT describe this image');
    });

    it('omits the scene block in non-Compose flows', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'My Book' } });
      expect(sys).not.toContain('THUMBNAIL IMAGE SHOWS');
    });

    it('truncates very long scene descriptions to keep tokens in check', () => {
      const longScene = 'x'.repeat(2000);
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'My Book', selectedSceneDescription: longScene },
      });
      // 500 cap means we never see the full 2000-char run
      expect(sys).not.toContain('x'.repeat(1000));
    });

    it('keeps story + scene blocks together when both are provided', () => {
      const sys = (useCase as any).getSystemMessage({
        prompt: {
          bookTitle: 'My Book',
          thumbnailContext: sampleContext,
          selectedSceneDescription: 'A young boy stands at a glowing door',
        },
      });
      expect(sys).toContain('STORY CONTEXT');
      expect(sys).toContain('THUMBNAIL IMAGE SHOWS');
      // story block must precede the scene block (logical reading order)
      expect(sys.indexOf('STORY CONTEXT')).toBeLessThan(sys.indexOf('THUMBNAIL IMAGE SHOWS'));
    });
  });

  describe('Backwards compatibility', () => {
    it('produces a valid System Prompt with no optional fields at all', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Solo' } });
      expect(sys).toContain('Curiosity Gap');
      expect(sys).toContain('"suggestions"');
      expect(sys).not.toContain('STORY CONTEXT');
      expect(sys).not.toContain('THUMBNAIL IMAGE SHOWS');
      expect(sys).not.toContain('TONE GUIDANCE');
    });
  });
});
