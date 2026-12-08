/**
 * Pattern C Integration Tests
 *
 * Verifies that template application happens exactly ONCE across
 * the EntityCreatorBaseUseCase hierarchy.
 *
 * Pattern C:
 * - formatUserMessage() returns RAW context (no template)
 * - getFormattedUserMessage() applies template ONCE
 *
 * This prevents the bug where templates were applied twice,
 * causing doubled template text in AI prompts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  EntityCreatorBaseUseCase,
  BaseEntityCreatorRequest,
  type Locale,
} from '@/usecases/ai-usecases/base/entity-creator-base.usecase';
import {
  SectionCreatorBaseUseCase,
  BaseSectionCreatorRequest,
} from '@/usecases/ai-usecases/book-section-creator/section-creator-base.usecase';
import { BaseAIResult } from '@/usecases/ai-usecases/base/scribomate-base-ai.usecase';
import type { UseCase } from '@/shared/config/usecase.config';

// -----------------------------------------------------------------
// Mock Setup
// -----------------------------------------------------------------

const mockBuildPrompt = vi.fn();
vi.mock('@/lib/ai/services/prompt-builder.service', () => ({
  PromptBuilderService: {
    buildPrompt: (...args: any[]) => mockBuildPrompt(...args),
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() =>
    Promise.resolve({
      getModelCost: vi.fn(() => ({
        provider: 'anthropic',
        costPerMillionInputTokens: 3.0,
        costPerMillionOutputTokens: 15.0,
      })),
    })
  ),
  getCostCalculatorCached: vi.fn(() =>
    Promise.resolve({
      calculateLLMCost: vi.fn(() => ({ totalCostDollars: 0.001 })),
    })
  ),
}));

vi.mock('@/shared/config/models.config', () => ({
  getModelConfig: vi.fn(() => ({
    name: 'test-model',
    baseUrl: 'https://api.test.com',
    temperature: 0.7,
  })),
}));

vi.mock('@/shared/utils/request-parser/BookContextRequestParser', () => ({
  BookContextRequestParser: {
    parseRequest: vi.fn(() => 'Parsed request'),
    parseRequestForUseCase: vi.fn(() => 'Parsed for use case'),
  },
}));

// -----------------------------------------------------------------
// Test Implementations
// -----------------------------------------------------------------

interface TestRequest extends BaseEntityCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

interface TestResult extends BaseAIResult {
  generatedContent: string;
}

/**
 * Concrete implementation for testing EntityCreatorBaseUseCase
 */
class TestEntityCreator extends EntityCreatorBaseUseCase<TestRequest, TestResult> {
  readonly useCase: UseCase = 'generate-genre';

  protected getEntityName(): string {
    return 'test-entity';
  }

  protected getFallbackSystemMessage(): string {
    return 'Fallback';
  }

  protected createResult(content: string, usedPrompt: string): TestResult {
    return {
      generatedContent: content,
      model: 'test-model',
      usedPrompt,
    };
  }

  // Expose for testing
  public testGetFormattedUserMessage(userMessage: string): string {
    return this.getFormattedUserMessage(userMessage);
  }

  public testFormatUserMessage(prompt: any): string {
    return this.formatUserMessage(prompt);
  }
}

/**
 * Concrete implementation for testing SectionCreatorBaseUseCase
 */
interface TestSectionRequest extends BaseSectionCreatorRequest {
  prompt: string | object;
  bookLanguage?: Locale;
}

class TestSectionCreator extends SectionCreatorBaseUseCase<TestSectionRequest, TestResult> {
  readonly useCase: UseCase = 'generate-beats';

  protected getEntityName(): string {
    return 'test-section';
  }

  protected getFallbackSystemMessage(): string {
    return 'Fallback';
  }

  protected formatContext(): string {
    return 'Raw section context from formatContext';
  }

  protected createResult(content: string, usedPrompt: string): TestResult {
    return {
      generatedContent: content,
      model: 'test-model',
      usedPrompt,
    };
  }

  // Expose for testing
  public testGetFormattedUserMessage(userMessage: string): string {
    return this.getFormattedUserMessage(userMessage);
  }

  public testFormatUserMessage(prompt: any): string {
    return this.formatUserMessage(prompt);
  }

  public setRequest(request: TestSectionRequest): void {
    this.currentRequest = request;
  }
}

// -----------------------------------------------------------------
// Tests
// -----------------------------------------------------------------

describe('Pattern C: Template Application', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Template is applied exactly ONCE', () => {
    const TEMPLATE_PREFIX = 'TEMPLATE_START|';
    const TEMPLATE_SUFFIX = '|TEMPLATE_END';
    const USER_INPUT = 'User provided content';

    beforeEach(() => {
      // Template with clear markers to detect duplication
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System message',
        userMessage: `${TEMPLATE_PREFIX}__USER_INPUT__${TEMPLATE_SUFFIX}`,
      });
    });

    it('EntityCreatorBaseUseCase applies template exactly once', () => {
      const useCase = new TestEntityCreator();

      const result = useCase.testGetFormattedUserMessage(USER_INPUT);

      // Template markers should appear exactly once
      expect(result).toBe(`${TEMPLATE_PREFIX}${USER_INPUT}${TEMPLATE_SUFFIX}`);

      // Count occurrences of template markers
      const prefixCount = (result.match(/TEMPLATE_START\|/g) || []).length;
      const suffixCount = (result.match(/\|TEMPLATE_END/g) || []).length;

      expect(prefixCount).toBe(1);
      expect(suffixCount).toBe(1);
    });

    it('SectionCreatorBaseUseCase applies template exactly once via parent', () => {
      const useCase = new TestSectionCreator();
      useCase.setRequest({ prompt: {}, bookLanguage: 'en' });

      // formatUserMessage returns RAW context
      const rawContext = useCase.testFormatUserMessage({});
      expect(rawContext).toBe('Raw section context from formatContext');
      expect(rawContext).not.toContain('TEMPLATE_START');

      // getFormattedUserMessage applies template
      const templatedResult = useCase.testGetFormattedUserMessage(rawContext);
      expect(templatedResult).toBe(`${TEMPLATE_PREFIX}${rawContext}${TEMPLATE_SUFFIX}`);

      // Count template markers
      const prefixCount = (templatedResult.match(/TEMPLATE_START\|/g) || []).length;
      const suffixCount = (templatedResult.match(/\|TEMPLATE_END/g) || []).length;

      expect(prefixCount).toBe(1);
      expect(suffixCount).toBe(1);
    });
  });

  describe('Template placeholder replacement', () => {
    it('correctly replaces single __USER_INPUT__ placeholder', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'Create a __USER_INPUT__ for the story',
      });

      const useCase = new TestEntityCreator();
      const result = useCase.testGetFormattedUserMessage('fantasy dragon');

      // Placeholder should be replaced
      expect(result).not.toContain('__USER_INPUT__');
      expect(result).toBe('Create a fantasy dragon for the story');
    });

    it('replaces only the first __USER_INPUT__ placeholder (expected behavior)', () => {
      // Note: Templates should have exactly ONE placeholder
      // This test documents the actual behavior for edge cases
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'First: __USER_INPUT__ Second: __USER_INPUT__',
      });

      const useCase = new TestEntityCreator();
      const result = useCase.testGetFormattedUserMessage('content');

      // String.replace() only replaces first occurrence
      expect(result).toBe('First: content Second: __USER_INPUT__');
    });

    it('handles content with special regex characters', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'Process: __USER_INPUT__',
      });

      const useCase = new TestEntityCreator();

      // Content with regex special chars
      const specialContent = '$100 (value) [array] {object} ^start end$ .* +? |or|';
      const result = useCase.testGetFormattedUserMessage(specialContent);

      expect(result).toBe(`Process: ${specialContent}`);
    });

    it('handles multiline content', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'Content:\n__USER_INPUT__\nEnd',
      });

      const useCase = new TestEntityCreator();
      const multilineContent = 'Line 1\nLine 2\nLine 3';
      const result = useCase.testGetFormattedUserMessage(multilineContent);

      expect(result).toBe(`Content:\n${multilineContent}\nEnd`);
    });
  });

  describe('Fallback behavior', () => {
    it('returns identity function when PromptBuilderService fails', () => {
      mockBuildPrompt.mockImplementation(() => {
        throw new Error('Service unavailable');
      });

      const useCase = new TestEntityCreator();
      const input = 'Raw user input';
      const result = useCase.testGetFormattedUserMessage(input);

      // Should return input unchanged (identity function)
      expect(result).toBe(input);
    });
  });

  describe('Flow verification: formatUserMessage -> getFormattedUserMessage', () => {
    it('complete flow applies template once at the end', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: '[TEMPLATED: __USER_INPUT__]',
      });

      const useCase = new TestSectionCreator();
      useCase.setRequest({ prompt: { data: 'test' }, bookLanguage: 'en' });

      // Step 1: formatUserMessage gets RAW context
      const rawContext = useCase.testFormatUserMessage({ data: 'test' });
      expect(rawContext).toBe('Raw section context from formatContext');
      expect(rawContext).not.toContain('[TEMPLATED:');

      // Step 2: getFormattedUserMessage applies template
      const finalResult = useCase.testGetFormattedUserMessage(rawContext);
      expect(finalResult).toBe('[TEMPLATED: Raw section context from formatContext]');

      // Verify template applied exactly once
      const templateCount = (finalResult.match(/\[TEMPLATED:/g) || []).length;
      expect(templateCount).toBe(1);
    });
  });
});
