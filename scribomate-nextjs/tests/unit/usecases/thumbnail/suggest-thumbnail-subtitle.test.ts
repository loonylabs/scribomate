/**
 * SuggestThumbnailSubtitleUseCase Unit Tests (TI02)
 *
 * Verifies the deepening-not-resolving subtitle prompt and the conditional
 * story-context block.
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

import { SuggestThumbnailSubtitleUseCase } from '@/usecases/ai-usecases/thumbnail/suggest-thumbnail-subtitle.usecase';
import type { ThumbnailContext } from '@/types/ScribomateBookData';

const sampleContext: ThumbnailContext = {
  storyHook: 'A boy finds a door that should not exist',
  keyDramaticMoment: 'He opens the door and the world flips',
  emotionalArc: 'curious → terrified → brave',
  mainCharacterCore: 'a quiet boy who longs for adventure',
  extractedAt: '2026-04-26T10:00:00.000Z',
};

describe('SuggestThumbnailSubtitleUseCase — Curiosity Gap Prompt', () => {
  let useCase: SuggestThumbnailSubtitleUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new SuggestThumbnailSubtitleUseCase();
  });

  describe('System Prompt baseline', () => {
    it('explains that the subtitle deepens, not resolves, the title tension', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys.toLowerCase()).toContain('deepens');
      expect(sys.toLowerCase()).toContain('not resolve');
    });

    it('shows BAD/GOOD examples', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).toContain('BAD');
      expect(sys).toContain('GOOD');
    });

    it('asks for exactly 3 suggestions in JSON shape', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).toContain('exactly 3');
      expect(sys).toContain('"suggestions"');
    });

    it('caps suggestions at 50 characters', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).toContain('50 characters');
    });
  });

  describe('Story context block', () => {
    it('includes emotionalArc + mainCharacter when thumbnailContext is provided', () => {
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'Test', thumbnailContext: sampleContext },
      });
      expect(sys).toContain('STORY CONTEXT');
      expect(sys).toContain('curious → terrified → brave');
      expect(sys).toContain('a quiet boy who longs for adventure');
    });

    it('omits the block when thumbnailContext is null', () => {
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'Test', thumbnailContext: null },
      });
      expect(sys).not.toContain('STORY CONTEXT');
    });

    it('omits the block when thumbnailContext is undefined (backwards compat)', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Test' } });
      expect(sys).not.toContain('STORY CONTEXT');
    });

    it('omits the block when emotionalArc + mainCharacter are both empty', () => {
      const empty: ThumbnailContext = {
        storyHook: 'hook',
        keyDramaticMoment: 'moment',
        emotionalArc: '',
        mainCharacterCore: '',
        extractedAt: '2026-04-26T10:00:00.000Z',
      };
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'Test', thumbnailContext: empty },
      });
      expect(sys).not.toContain('STORY CONTEXT');
    });

    it('renders a partial block when only one of the two context fields is set', () => {
      const partial: ThumbnailContext = {
        storyHook: '',
        keyDramaticMoment: '',
        emotionalArc: 'sad → hopeful',
        mainCharacterCore: '',
        extractedAt: '2026-04-26T10:00:00.000Z',
      };
      const sys = (useCase as any).getSystemMessage({
        prompt: { bookTitle: 'Test', thumbnailContext: partial },
      });
      expect(sys).toContain('STORY CONTEXT');
      expect(sys).toContain('sad → hopeful');
      expect(sys).not.toContain('Main Character');
    });
  });

  describe('Backwards compatibility', () => {
    it('produces a valid System Prompt with no optional fields at all', () => {
      const sys = (useCase as any).getSystemMessage({ prompt: { bookTitle: 'Solo' } });
      expect(sys).toContain('"suggestions"');
      expect(sys).not.toContain('STORY CONTEXT');
      expect(sys).not.toContain('TONE GUIDANCE');
    });
  });
});
