/**
 * Tests for AnalyzeMomentRefUseCase
 *
 * Validates:
 * - createResult parsing of structured JSON responses
 * - Handling of markdown-wrapped JSON
 * - Error handling for malformed responses
 * - Legacy fallback (sharedElements → allElements conversion)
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

import { AnalyzeMomentRefUseCase } from '@/usecases/ai-usecases/illustration/AnalyzeMomentRefUseCase';

describe('AnalyzeMomentRefUseCase', () => {
  let useCase: AnalyzeMomentRefUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new AnalyzeMomentRefUseCase();
  });

  describe('useCase property', () => {
    it('should have correct useCase ID', () => {
      expect(useCase.useCase).toBe('illustration-analyze-moment-ref');
    });
  });

  describe('createResult', () => {
    it('parses valid JSON response with allElements', () => {
      const validResponse = JSON.stringify({
        allElements: [
          {
            name: 'pink fluffy slipper',
            visualDescription: 'A large, fluffy pink slipper with soft fabric texture, rounded toe, and slightly worn appearance',
            category: 'object',
            isShared: true,
          },
          {
            name: 'green caterpillar',
            visualDescription: 'A small bright green caterpillar with yellow spots and tiny black eyes',
            category: 'character',
            isShared: true,
          },
          {
            name: 'wooden shelf',
            visualDescription: 'A rustic wooden shelf with visible grain pattern',
            category: 'environment',
            isShared: false,
          },
        ],
      });

      const result = (useCase as any).createResult(validResponse, 'test-prompt');

      expect(result.allElements).toHaveLength(3);
      expect(result.allElements[0].name).toBe('pink fluffy slipper');
      expect(result.allElements[0].isShared).toBe(true);
      expect(result.allElements[1].name).toBe('green caterpillar');
      expect(result.allElements[2].isShared).toBe(false);
    });

    it('handles JSON wrapped in markdown code blocks', () => {
      const wrappedResponse = '```json\n' + JSON.stringify({
        allElements: [{ name: 'dragon', visualDescription: 'A red dragon with golden scales', category: 'character', isShared: true }],
      }) + '\n```';

      const result = (useCase as any).createResult(wrappedResponse, 'test-prompt');

      expect(result.allElements).toHaveLength(1);
      expect(result.allElements[0].name).toBe('dragon');
    });

    it('filters out invalid allElement entries', () => {
      const response = JSON.stringify({
        allElements: [
          { name: 'valid element', visualDescription: 'A valid description', category: 'object', isShared: true },
          { name: 123, visualDescription: 'invalid name type', category: 'object', isShared: true }, // Invalid: name not string
          { name: 'missing description', category: 'object' }, // Invalid: no visualDescription
          { name: 'missing category', visualDescription: 'desc' }, // Invalid: no category
        ],
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.allElements).toHaveLength(1);
      expect(result.allElements[0].name).toBe('valid element');
    });

    it('handles malformed JSON gracefully', () => {
      const invalidResponse = 'This is not valid JSON at all';

      const result = (useCase as any).createResult(invalidResponse, 'test-prompt');

      expect(result.allElements).toEqual([]);
      expect((useCase as any)._lastParseError).toContain('failed to parse');
    });

    it('handles missing required fields (empty response)', () => {
      const response = JSON.stringify({});

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.allElements).toEqual([]);
    });

    it('falls back to legacy sharedElements when allElements is missing', () => {
      const response = JSON.stringify({
        sharedElements: [{ name: 'test', visualDescription: 'test desc' }],
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      // Legacy sharedElements converted to allElements with category='object' and isShared=true
      expect(result.allElements).toHaveLength(1);
      expect(result.allElements[0]).toEqual({
        name: 'test',
        visualDescription: 'test desc',
        category: 'object',
        isShared: true,
      });
    });

    it('defaults isShared to false when not provided', () => {
      const response = JSON.stringify({
        allElements: [
          { name: 'element', visualDescription: 'desc', category: 'object' },
        ],
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.allElements[0].isShared).toBe(false);
    });

    it('normalizes invalid category to object', () => {
      const response = JSON.stringify({
        allElements: [
          { name: 'element', visualDescription: 'desc', category: 'invalid-category', isShared: true },
        ],
      });

      const result = (useCase as any).createResult(response, 'test-prompt');

      expect(result.allElements[0].category).toBe('object');
    });
  });
});

describe('AnalyzeMomentRefUseCase Config', () => {
  it('should have config entry in USE_CASE_CONFIG', async () => {
    // Re-import the actual config (not mocked)
    vi.doUnmock('@/shared/config/usecase.config');
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['illustration-analyze-moment-ref']).toBeDefined();
  });

  it('should have appropriate maxTokens', async () => {
    vi.doUnmock('@/shared/config/usecase.config');
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    const config = USE_CASE_CONFIG['illustration-analyze-moment-ref'];
    expect(config.maxTokens).toBe(2048);
  });

  it('should default to superBudget tier', async () => {
    vi.doUnmock('@/shared/config/usecase.config');
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    const config = USE_CASE_CONFIG['illustration-analyze-moment-ref'];
    expect(config.default).toBe('superBudget');
  });
});
