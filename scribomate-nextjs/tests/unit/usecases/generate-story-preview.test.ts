/**
 * GenerateStoryPreviewUseCase Unit Tests
 *
 * Tests the story preview generation use case logic.
 * Uses importOriginal pattern to preserve all middleware exports.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the base class - using importOriginal to preserve all exports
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

// Mock model config
vi.mock('@/shared/config/models.config', () => ({
  getModelConfig: vi.fn(() => ({
    name: 'test-model',
    baseUrl: 'https://test.api',
    temperature: 0.7,
  })),
}));

// Mock model config cache
vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() => Promise.resolve({})),
  getCostCalculatorCached: vi.fn(() =>
    Promise.resolve({
      calculateLLMCost: vi.fn(() => Promise.resolve({ totalCostDollars: 0.003 })),
    })
  ),
}));

// Import after mocks are set up
import { GenerateStoryPreviewUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-preview.usecase';

describe('GenerateStoryPreviewUseCase', () => {
  let useCase: GenerateStoryPreviewUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GenerateStoryPreviewUseCase();
  });

  describe('createResult', () => {
    const validPreviewResponse = {
      storyCard: {
        characters: [
          { name: 'Anna', role: 'Protagonist', trait: 'determined', isMain: true },
          { name: 'Max', role: 'Sidekick', trait: 'loyal', isMain: false },
        ],
        settings: [{ name: 'Old Mansion', description: 'A mysterious Victorian house' }],
        centralConflict: 'A family secret threatens to destroy everything.',
        relationships: [
          { from: 'Anna', to: 'Max', type: 'trusts', fromType: 'character', toType: 'character' },
        ],
        genre: 'Mystery',
        subgenres: ['Drama'],
        tones: ['suspenseful', 'emotional'],
        timePeriod: 'Present day',
      },
      blurb: {
        full: 'When Anna inherits an old mansion, she discovers secrets that her family tried to bury.',
        hook: 'Some secrets refuse to stay buried.',
        centralQuestion: 'What dark truth lies hidden in the basement?',
      },
      suggestedTitle: 'The Letters in the Cellar',
      readinessFeedback: {
        isReady: true,
        message: 'Your story is well-developed! Ready for the Book Creator.',
      },
    };

    it('parses valid JSON response correctly', () => {
      const response = JSON.stringify(validPreviewResponse);
      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.preview.storyCard.characters).toHaveLength(2);
      expect(result.preview.storyCard.characters[0].name).toBe('Anna');
      expect(result.preview.blurb.full).toContain('Anna');
      expect(result.preview.suggestedTitle).toBe('The Letters in the Cellar');
      expect(result.preview.readinessFeedback.isReady).toBe(true);
    });

    it('handles JSON wrapped in markdown code blocks', () => {
      const wrappedResponse = '```json\n' + JSON.stringify(validPreviewResponse) + '\n```';
      const result = (useCase as any).createResult(wrappedResponse, 'test-prompt');

      expect(result.preview.suggestedTitle).toBe('The Letters in the Cellar');
    });

    it('limits characters to maximum 5', () => {
      const manyCharacters = {
        ...validPreviewResponse,
        storyCard: {
          ...validPreviewResponse.storyCard,
          characters: Array(10)
            .fill(null)
            .map((_, i) => ({
              name: `Character ${i}`,
              role: 'Extra',
              trait: 'minor',
              isMain: false,
            })),
        },
      };

      const result = (useCase as any).createResult(JSON.stringify(manyCharacters), 'test-prompt');

      expect(result.preview.storyCard.characters).toHaveLength(5);
    });

    it('limits settings to maximum 3', () => {
      const manySettings = {
        ...validPreviewResponse,
        storyCard: {
          ...validPreviewResponse.storyCard,
          settings: Array(10)
            .fill(null)
            .map((_, i) => ({
              name: `Setting ${i}`,
              description: 'A place',
            })),
        },
      };

      const result = (useCase as any).createResult(JSON.stringify(manySettings), 'test-prompt');

      expect(result.preview.storyCard.settings).toHaveLength(3);
    });

    it('limits relationships to maximum 6', () => {
      const manyRelationships = {
        ...validPreviewResponse,
        storyCard: {
          ...validPreviewResponse.storyCard,
          relationships: Array(10)
            .fill(null)
            .map((_, i) => ({
              from: 'Anna',
              to: `Target ${i}`,
              type: 'knows',
              fromType: 'character',
              toType: 'character',
            })),
        },
      };

      const result = (useCase as any).createResult(JSON.stringify(manyRelationships), 'test-prompt');

      expect(result.preview.storyCard.relationships).toHaveLength(6);
    });

    it('validates suggested topic values', () => {
      const invalidTopic = {
        ...validPreviewResponse,
        readinessFeedback: {
          isReady: false,
          message: 'Need more details',
          suggestedTopic: 'invalid_topic',
        },
      };

      const result = (useCase as any).createResult(JSON.stringify(invalidTopic), 'test-prompt');

      expect(result.preview.readinessFeedback.suggestedTopic).toBeUndefined();
    });

    it('accepts valid suggested topics', () => {
      const validTopics = ['characters', 'plot', 'setting', 'audience', 'conflict', 'tone'];

      for (const topic of validTopics) {
        const response = {
          ...validPreviewResponse,
          readinessFeedback: {
            isReady: false,
            message: 'Need more details',
            suggestedTopic: topic,
          },
        };

        const result = (useCase as any).createResult(JSON.stringify(response), 'test-prompt');

        expect(result.preview.readinessFeedback.suggestedTopic).toBe(topic);
      }
    });

    it('returns fallback preview on parse error (German)', () => {
      (useCase as any)._currentLocale = 'de';
      const invalidResponse = 'Not valid JSON at all';

      const result = (useCase as any).createResult(invalidResponse, 'test-prompt');

      expect(result.preview.suggestedTitle).toBe('Unbenanntes Projekt');
      expect(result.preview.readinessFeedback.isReady).toBe(false);
    });

    it('returns fallback preview on parse error (English)', () => {
      (useCase as any)._currentLocale = 'en';
      const invalidResponse = 'Not valid JSON at all';

      const result = (useCase as any).createResult(invalidResponse, 'test-prompt');

      expect(result.preview.suggestedTitle).toBe('Untitled Project');
      expect(result.preview.readinessFeedback.isReady).toBe(false);
    });

    it('handles missing storyCard gracefully', () => {
      const missingCard = {
        blurb: validPreviewResponse.blurb,
        suggestedTitle: 'Test',
        readinessFeedback: validPreviewResponse.readinessFeedback,
      };

      const result = (useCase as any).createResult(JSON.stringify(missingCard), 'test-prompt');

      // Should return fallback due to missing storyCard
      expect(result.preview.storyCard.characters).toBeDefined();
    });
  });

  describe('_validateCharacters', () => {
    it('returns default character for empty array', () => {
      const result = (useCase as any)._validateCharacters([]);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Unknown');
      expect(result[0].isMain).toBe(true);
    });

    it('normalizes character data with truthy isMain', () => {
      const characters = [{ name: 'Anna', isMain: 'yes' }]; // isMain is truthy string

      const result = (useCase as any)._validateCharacters(characters);

      expect(result[0].isMain).toBe(true); // Boolean('yes') === true (truthy)
    });

    it('normalizes character data with falsy isMain', () => {
      const characters = [{ name: 'Anna', isMain: '' }]; // isMain is falsy string

      const result = (useCase as any)._validateCharacters(characters);

      expect(result[0].isMain).toBe(false); // Boolean('') === false (falsy)
    });
  });

  describe('_validateRelationships', () => {
    it('filters out invalid relationships', () => {
      const relationships = [
        { from: 'Anna', to: 'Max', type: 'loves', fromType: 'character', toType: 'character' },
        { from: 'Anna', to: 'Max', type: 'missing', fromType: 'invalid', toType: 'character' },
        { from: 'Anna' }, // Missing fields
      ];

      const result = (useCase as any)._validateRelationships(relationships);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('loves');
    });
  });
});
