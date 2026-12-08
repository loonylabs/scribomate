/**
 * GenerateBlurbUseCase Unit Tests
 *
 * Tests the blurb generation use case logic without API calls.
 * Uses importOriginal pattern to preserve all middleware exports.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the base class execute method - using importOriginal to preserve all exports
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
      calculateLLMCost: vi.fn(() => Promise.resolve({ totalCostDollars: 0.001 })),
    })
  ),
}));

// Import after mocks are set up
import { GenerateBlurbUseCase } from '@/usecases/ai-usecases/whiteboard/generate-blurb.usecase';

describe('GenerateBlurbUseCase', () => {
  let useCase: GenerateBlurbUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GenerateBlurbUseCase();
  });

  describe('createResult', () => {
    it('parses valid JSON response correctly', () => {
      const validResponse = JSON.stringify({
        blurb: 'This is a test blurb about a hero.',
        hook: 'What if everything you knew was wrong?',
        centralQuestion: 'Will the hero save the day?',
        genrePhrase: 'A gripping fantasy adventure.',
      });

      // Access protected method via type assertion
      const result = (useCase as any).createResult(validResponse, 'test-prompt');

      expect(result.blurb).toBeDefined();
      expect(result.blurb.blurb).toBe('This is a test blurb about a hero.');
      expect(result.blurb.hook).toBe('What if everything you knew was wrong?');
      expect(result.blurb.centralQuestion).toBe('Will the hero save the day?');
      expect(result.blurb.genrePhrase).toBe('A gripping fantasy adventure.');
    });

    it('handles JSON wrapped in markdown code blocks', () => {
      const wrappedResponse = '```json\n{"blurb": "Test blurb", "hook": "Hook"}\n```';

      const result = (useCase as any).createResult(wrappedResponse, 'test-prompt');

      expect(result.blurb.blurb).toBe('Test blurb');
      expect(result.blurb.hook).toBe('Hook');
    });

    it('extracts hook from blurb if not provided', () => {
      const responseWithoutHook = JSON.stringify({
        blurb: 'First sentence here. Second sentence follows.',
        centralQuestion: 'What happens next?',
        genrePhrase: 'A mystery novel.',
      });

      const result = (useCase as any).createResult(responseWithoutHook, 'test-prompt');

      expect(result.blurb.hook).toBe('First sentence here.');
    });

    it('returns fallback blurb on parse error (German)', () => {
      (useCase as any)._currentLocale = 'de';
      const invalidResponse = 'This is not valid JSON';

      const result = (useCase as any).createResult(invalidResponse, 'test-prompt');

      expect(result.blurb.blurb).toContain('Geschichte');
      expect(result.generatedContent).toBe(invalidResponse);
    });

    it('returns fallback blurb on parse error (English)', () => {
      (useCase as any)._currentLocale = 'en';
      const invalidResponse = 'This is not valid JSON';

      const result = (useCase as any).createResult(invalidResponse, 'test-prompt');

      expect(result.blurb.blurb).toContain('story');
      expect(result.generatedContent).toBe(invalidResponse);
    });
  });

  describe('_formatConversationHistory', () => {
    it('formats conversation history correctly', () => {
      const history = [
        { role: 'user' as const, content: 'Hello', timestamp: '2024-01-01' },
        { role: 'assistant' as const, content: 'Hi there', timestamp: '2024-01-01' },
      ];

      const formatted = (useCase as any)._formatConversationHistory(history);

      expect(formatted).toContain('Nutzer: Hello');
      expect(formatted).toContain('Assistent: Hi there');
    });

    it('returns placeholder for empty history', () => {
      const formatted = (useCase as any)._formatConversationHistory([]);

      expect(formatted).toBe('No conversation history available.');
    });
  });

  describe('_extractHook', () => {
    it('extracts first sentence as hook', () => {
      const blurb = 'This is the hook! And this is more text.';
      const hook = (useCase as any)._extractHook(blurb);

      expect(hook).toBe('This is the hook!');
    });

    it('handles question marks', () => {
      const blurb = 'What if you could fly? Everything would change.';
      const hook = (useCase as any)._extractHook(blurb);

      expect(hook).toBe('What if you could fly?');
    });

    it('truncates long text without sentence ending', () => {
      const blurb = 'A'.repeat(200);
      const hook = (useCase as any)._extractHook(blurb);

      expect(hook.length).toBe(100);
    });
  });
});
