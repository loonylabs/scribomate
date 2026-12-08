/**
 * Tests for ComposeMomentRefPromptUseCase
 *
 * Validates:
 * - createResult parsing of JSON responses
 * - Handling of markdown-wrapped JSON
 * - Prompt trimming at 1500 chars
 * - Error handling for malformed responses
 * - UseCase config registration
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock LLM middleware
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

vi.mock('@/shared/config/usecase.config', () => ({
  getMaxTokensForUseCase: vi.fn(() => 2048),
  DEFAULT_MAX_TOKENS: 2048,
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { ComposeMomentRefPromptUseCase } from '@/usecases/ai-usecases/illustration/ComposeMomentRefPromptUseCase';

describe('ComposeMomentRefPromptUseCase', () => {
  let useCase: ComposeMomentRefPromptUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new ComposeMomentRefPromptUseCase();
  });

  describe('useCase property', () => {
    it('should have correct useCase ID', () => {
      expect(useCase.useCase).toBe('illustration-compose-moment-ref-prompt');
    });
  });

  describe('createResult', () => {
    it('parses valid JSON response with prompt and characters', () => {
      const validResponse = JSON.stringify({
        prompt: 'A small fluffy rabbit named Todd tumbles through a treehouse hatch, his wet fur dripping. A large fluffy pink slipper sits in the corner. Watercolor style.',
        mentionedCharacters: ['Todd'],
      });

      const result = (useCase as any).createResult(validResponse, 'test-prompt');

      expect(result.prompt).toContain('Todd tumbles through a treehouse hatch');
      expect(result.mentionedCharacters).toEqual(['Todd']);
    });

    it('handles JSON wrapped in markdown code blocks', () => {
      const wrappedResponse = '```json\n' + JSON.stringify({
        prompt: 'A golden dragon soars above a misty lake. Watercolor style.',
        mentionedCharacters: [],
      }) + '\n```';

      const result = (useCase as any).createResult(wrappedResponse, 'test-prompt');

      expect(result.prompt).toContain('golden dragon');
      expect(result.mentionedCharacters).toEqual([]);
    });

    it('trims prompt at 1500 characters', () => {
      const longPrompt = 'A '.repeat(1000); // 2000 chars
      const response = JSON.stringify({
        prompt: longPrompt,
        mentionedCharacters: [],
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.prompt.length).toBeLessThanOrEqual(1500);
    });

    it('handles missing mentionedCharacters field', () => {
      const response = JSON.stringify({
        prompt: 'A beautiful sunset over the lake.',
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.prompt).toContain('sunset');
      expect(result.mentionedCharacters).toEqual([]);
    });

    it('handles missing prompt field by setting parse error', () => {
      const response = JSON.stringify({
        mentionedCharacters: ['Todd'],
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.prompt).toBe('');
      expect((useCase as any)._lastParseError).toContain('failed to parse');
    });

    it('handles malformed JSON gracefully', () => {
      const invalidResponse = 'This is not valid JSON at all';

      const result = (useCase as any).createResult(invalidResponse, 'test-prompt');

      expect(result.prompt).toBe('');
      expect(result.mentionedCharacters).toEqual([]);
      expect((useCase as any)._lastParseError).toContain('failed to parse');
    });

    it('preserves generatedContent and usedPrompt', () => {
      const response = JSON.stringify({
        prompt: 'A simple scene.',
        mentionedCharacters: [],
      });

      const result = (useCase as any).createResult(response, 'my-used-prompt');

      expect(result.generatedContent).toBe(response);
      expect(result.usedPrompt).toBe('my-used-prompt');
    });
  });
});

describe('ComposeMomentRefPromptUseCase Config', () => {
  it('should have config entry in USE_CASE_CONFIG', async () => {
    vi.doUnmock('@/shared/config/usecase.config');
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['illustration-compose-moment-ref-prompt']).toBeDefined();
  });

  it('should have appropriate maxTokens', async () => {
    vi.doUnmock('@/shared/config/usecase.config');
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    const config = USE_CASE_CONFIG['illustration-compose-moment-ref-prompt'];
    expect(config.maxTokens).toBe(2048);
  });

  it('should have retries configured', async () => {
    vi.doUnmock('@/shared/config/usecase.config');
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    const config = USE_CASE_CONFIG['illustration-compose-moment-ref-prompt'];
    expect(config.retries).toBe(2);
  });

  it('should default to superBudget tier', async () => {
    vi.doUnmock('@/shared/config/usecase.config');
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    const config = USE_CASE_CONFIG['illustration-compose-moment-ref-prompt'];
    expect(config.default).toBe('superBudget');
  });
});
