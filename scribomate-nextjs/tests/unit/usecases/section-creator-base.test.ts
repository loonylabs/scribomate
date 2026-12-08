/**
 * SectionCreatorBaseUseCase Unit Tests
 *
 * Tests the Section Creator specific base class that adds:
 * - formatUserMessage() dispatch based on prompt type
 * - formatContext() delegation for object prompts
 *
 * Since SectionCreatorBaseUseCase is abstract, we create a concrete
 * test implementation for testing.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SectionCreatorBaseUseCase,
  BaseSectionCreatorRequest,
  type Locale,
} from '@/usecases/ai-usecases/book-section-creator/section-creator-base.usecase';
import { BaseAIResult } from '@/usecases/ai-usecases/base/scribomate-base-ai.usecase';
import type { UseCase } from '@/shared/config/usecase.config';

// Mock the PromptBuilderService
const mockBuildPrompt = vi.fn();
vi.mock('@/lib/ai/services/prompt-builder.service', () => ({
  PromptBuilderService: {
    buildPrompt: (...args: any[]) => mockBuildPrompt(...args),
  },
}));

// Mock the logger
vi.mock('@/lib/logging', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock the model config cache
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

// Mock the shared config
vi.mock('@/shared/config/models.config', () => ({
  getModelConfig: vi.fn(() => ({
    name: 'test-model',
    baseUrl: 'https://api.test.com',
    temperature: 0.7,
  })),
}));

// Mock BookContextRequestParser
vi.mock('@/shared/utils/request-parser/BookContextRequestParser', () => ({
  BookContextRequestParser: {
    parseRequest: vi.fn(() => 'Parsed request'),
    parseRequestForUseCase: vi.fn((_request: any, _useCaseName: string) => 'Parsed for use case'),
    extractContextData: vi.fn(() => ({
      userInstruction: 'Test instruction',
      bookContext: { genre: 'Fantasy' },
    })),
    formatBookContext: vi.fn(() => 'Genre: Fantasy'),
  },
}));

// -----------------------------------------------------------------
// Test Implementation of SectionCreatorBaseUseCase
// -----------------------------------------------------------------

interface TestSectionRequest extends BaseSectionCreatorRequest {
  prompt: string | object;
  bookLanguage?: Locale;
  currentSectionIndex?: number;
  sections?: any[];
}

interface TestSectionResult extends BaseAIResult {
  generatedContent: string;
  sectionData: object;
}

class TestSectionCreatorUseCase extends SectionCreatorBaseUseCase<TestSectionRequest, TestSectionResult> {
  readonly useCase: UseCase = 'generate-beats';
  public readonly testEntityName: string;
  public formatContextCallCount = 0;
  public lastFormatContextRequest?: TestSectionRequest;

  constructor(entityName: string = 'beats') {
    super();
    this.testEntityName = entityName;
  }

  protected getEntityName(): string {
    return this.testEntityName;
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Fallback Systemnachricht (DE)'
      : 'Fallback system message (EN)';
  }

  protected formatContext(request: TestSectionRequest): string {
    this.formatContextCallCount++;
    this.lastFormatContextRequest = request;
    return `Formatted context for section ${request.currentSectionIndex ?? 0}`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): TestSectionResult {
    return {
      generatedContent: content,
      sectionData: { beats: [] },
      model: 'test-model',
      usedPrompt,
      thinking,
    };
  }

  // Expose protected methods for testing
  public exposedFormatUserMessage(prompt: any): string {
    return this.formatUserMessage(prompt);
  }

  public get exposedCurrentLocale(): Locale {
    return this._currentLocale;
  }

  public get exposedCurrentRequest(): TestSectionRequest | undefined {
    return this.currentRequest;
  }

  public setCurrentRequest(request: TestSectionRequest): void {
    this.currentRequest = request;
  }
}

// -----------------------------------------------------------------
// Tests
// -----------------------------------------------------------------

describe('SectionCreatorBaseUseCase', () => {
  let useCase: TestSectionCreatorUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new TestSectionCreatorUseCase('beats');

    // Default mock setup
    mockBuildPrompt.mockReturnValue({
      systemMessage: 'Mock system message for beats',
      userMessage: 'Beat template: __USER_INPUT__',
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  // -----------------------------------------------------------------
  // formatUserMessage() tests
  // -----------------------------------------------------------------
  describe('formatUserMessage()', () => {
    it('returns string prompt as-is (legacy format)', () => {
      const stringPrompt = 'Generate beats for section 1';

      const result = useCase.exposedFormatUserMessage(stringPrompt);

      expect(result).toBe(stringPrompt);
      expect(useCase.formatContextCallCount).toBe(0);
    });

    it('calls formatContext() when prompt is an object', () => {
      const objectPrompt = {
        sectionIndex: 1,
        bookContext: { genre: 'Fantasy' },
      };

      // Set up currentRequest
      useCase.setCurrentRequest({
        prompt: objectPrompt,
        currentSectionIndex: 1,
        bookLanguage: 'en',
      });

      const result = useCase.exposedFormatUserMessage(objectPrompt);

      expect(useCase.formatContextCallCount).toBe(1);
      expect(result).toBe('Formatted context for section 1');
    });

    it('passes currentRequest to formatContext()', () => {
      const objectPrompt = {
        data: 'test',
      };

      const expectedRequest: TestSectionRequest = {
        prompt: objectPrompt,
        currentSectionIndex: 5,
        bookLanguage: 'de',
        sections: [{ id: 1 }, { id: 2 }],
      };

      useCase.setCurrentRequest(expectedRequest);
      useCase.exposedFormatUserMessage(objectPrompt);

      expect(useCase.lastFormatContextRequest).toEqual(expectedRequest);
    });

    it('handles empty object prompt', () => {
      const emptyPrompt = {};

      useCase.setCurrentRequest({
        prompt: emptyPrompt,
        bookLanguage: 'en',
      });

      const result = useCase.exposedFormatUserMessage(emptyPrompt);

      expect(useCase.formatContextCallCount).toBe(1);
      expect(result).toContain('Formatted context');
    });

    it('handles array prompt as object', () => {
      const arrayPrompt = ['item1', 'item2'];

      useCase.setCurrentRequest({
        prompt: arrayPrompt,
        currentSectionIndex: 2,
        bookLanguage: 'en',
      });

      const result = useCase.exposedFormatUserMessage(arrayPrompt);

      // Arrays are objects, so formatContext should be called
      expect(useCase.formatContextCallCount).toBe(1);
      expect(result).toBe('Formatted context for section 2');
    });

    it('handles null prompt by delegating to formatContext', () => {
      useCase.setCurrentRequest({
        prompt: 'test',
        currentSectionIndex: 0,
        bookLanguage: 'en',
      });

      // null is not a string, so it should fall through to formatContext
      const result = useCase.exposedFormatUserMessage(null);

      expect(useCase.formatContextCallCount).toBe(1);
    });

    it('preserves special characters in string prompt', () => {
      const specialPrompt = 'Generate beats with "quotes" and <tags> & symbols';

      const result = useCase.exposedFormatUserMessage(specialPrompt);

      expect(result).toBe(specialPrompt);
    });
  });

  // -----------------------------------------------------------------
  // Inheritance tests
  // -----------------------------------------------------------------
  describe('Inheritance', () => {
    it('inherits getEntityName pattern from EntityCreatorBaseUseCase', () => {
      expect(useCase.testEntityName).toBe('beats');
    });

    it('inherits locale management from EntityCreatorBaseUseCase', () => {
      expect(useCase.exposedCurrentLocale).toBe('de');
    });

    it('inherits getFallbackSystemMessage pattern', () => {
      const deMessage = useCase['getFallbackSystemMessage']('de');
      const enMessage = useCase['getFallbackSystemMessage']('en');

      expect(deMessage).toContain('DE');
      expect(enMessage).toContain('EN');
    });
  });

  // -----------------------------------------------------------------
  // Integration with parent class
  // -----------------------------------------------------------------
  describe('Integration with EntityCreatorBaseUseCase', () => {
    it('can use getSystemMessage from parent', () => {
      const systemMessage = useCase['getSystemMessage']();

      expect(systemMessage).toBe('Mock system message for beats');
      expect(mockBuildPrompt).toHaveBeenCalledWith(
        expect.objectContaining({
          entityName: 'beats',
        })
      );
    });

    it('can use getUserTemplate from parent', () => {
      const template = useCase['getUserTemplate']();
      const result = template('test input');

      expect(result).toBe('Beat template: test input');
    });

    it('can use getFormattedUserMessage from parent (Pattern C)', () => {
      const result = useCase['getFormattedUserMessage']('raw context');

      expect(result).toBe('Beat template: raw context');
    });

    it('getParameterOverrides returns maxTokens: 16384', () => {
      const overrides = useCase['getParameterOverrides']();

      expect(overrides).toEqual({ maxTokens: 16384 });
    });
  });

  // -----------------------------------------------------------------
  // Entity name variations
  // -----------------------------------------------------------------
  describe('Entity name variations', () => {
    const sectionCreatorEntities = ['beats', 'drafts', 'critique', 'summary', 'rewrite'];

    sectionCreatorEntities.forEach((entityName) => {
      it(`works with entity name "${entityName}"`, () => {
        const specificUseCase = new TestSectionCreatorUseCase(entityName);

        specificUseCase['getSystemMessage']();

        expect(mockBuildPrompt).toHaveBeenCalledWith(
          expect.objectContaining({
            entityName,
          })
        );
      });
    });
  });

  // -----------------------------------------------------------------
  // Pattern C verification
  // -----------------------------------------------------------------
  describe('Pattern C: Template application', () => {
    it('formatUserMessage returns RAW context without template', () => {
      const objectPrompt = { sectionIndex: 1 };

      useCase.setCurrentRequest({
        prompt: objectPrompt,
        currentSectionIndex: 1,
        bookLanguage: 'en',
      });

      const rawContext = useCase.exposedFormatUserMessage(objectPrompt);

      // Should be raw context from formatContext, NOT wrapped in template
      expect(rawContext).toBe('Formatted context for section 1');
      expect(rawContext).not.toContain('Beat template:');
    });

    it('getFormattedUserMessage applies template to raw context', () => {
      const rawContext = 'Formatted context for section 1';

      const templatedResult = useCase['getFormattedUserMessage'](rawContext);

      // Should now include template
      expect(templatedResult).toBe('Beat template: Formatted context for section 1');
    });
  });
});
