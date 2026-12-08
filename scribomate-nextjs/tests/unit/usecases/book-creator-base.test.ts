/**
 * BookCreatorBaseUseCase Unit Tests
 *
 * Tests the Book Creator specific base class that adds:
 * - buildEnrichedPrompt() - Book context injection
 * - Integration with BookContextRequestParser
 *
 * Since BookCreatorBaseUseCase is abstract, we create a concrete
 * test implementation for testing.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  BookCreatorBaseUseCase,
  BaseBookCreatorRequest,
  type Locale,
} from '@/usecases/ai-usecases/book-creator/book-creator-base.usecase';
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
const mockExtractContextData = vi.fn();
const mockFormatBookContext = vi.fn();

vi.mock('@/shared/utils/request-parser/BookContextRequestParser', () => ({
  BookContextRequestParser: {
    parseRequest: vi.fn(() => 'Parsed request'),
    extractContextData: (...args: any[]) => mockExtractContextData(...args),
    formatBookContext: (...args: any[]) => mockFormatBookContext(...args),
  },
}));

// -----------------------------------------------------------------
// Test Implementation of BookCreatorBaseUseCase
// -----------------------------------------------------------------

interface TestRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

interface TestResult extends BaseAIResult {
  generatedContent: string;
  items: string[];
}

class TestBookCreatorUseCase extends BookCreatorBaseUseCase<TestRequest, TestResult> {
  readonly useCase: UseCase = 'generate-genre';
  public readonly testEntityName: string;

  constructor(entityName: string = 'test-entity') {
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

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): TestResult {
    return {
      generatedContent: content,
      items: ['item1', 'item2'],
      model: 'test-model',
      usedPrompt,
      thinking,
    };
  }

  // Expose protected methods for testing
  public exposedBuildEnrichedPrompt(request: TestRequest): string {
    return this.buildEnrichedPrompt(request);
  }

  public get exposedCurrentLocale(): Locale {
    return this._currentLocale;
  }

  public get exposedCurrentRequest(): TestRequest | undefined {
    return this.currentRequest;
  }
}

// -----------------------------------------------------------------
// Tests
// -----------------------------------------------------------------

describe('BookCreatorBaseUseCase', () => {
  let useCase: TestBookCreatorUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new TestBookCreatorUseCase('genre');

    // Default mock setup
    mockBuildPrompt.mockReturnValue({
      systemMessage: 'Mock system message',
      userMessage: 'Template: __USER_INPUT__',
    });

    mockExtractContextData.mockReturnValue({
      userInstruction: 'Test instruction',
      bookContext: {
        genre: 'Fantasy',
        setting: 'Medieval kingdom',
      },
    });

    mockFormatBookContext.mockReturnValue('Genre: Fantasy\nSetting: Medieval kingdom');
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  // -----------------------------------------------------------------
  // buildEnrichedPrompt() tests
  // -----------------------------------------------------------------
  describe('buildEnrichedPrompt()', () => {
    it('returns user instruction only when no scribomateBookData', () => {
      const request: TestRequest = {
        prompt: 'Create a fantasy genre',
        bookLanguage: 'en',
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      expect(result).toBe('Create a fantasy genre');
      expect(mockExtractContextData).not.toHaveBeenCalled();
    });

    it('returns user instruction only when scribomateBookData has no book', () => {
      const request: TestRequest = {
        prompt: 'Create a fantasy genre',
        bookLanguage: 'en',
        scribomateBookData: {
          // No book property
        },
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      expect(result).toBe('Create a fantasy genre');
      expect(mockExtractContextData).not.toHaveBeenCalled();
    });

    it('returns user instruction when formatted context is too short (<20 chars)', () => {
      mockFormatBookContext.mockReturnValue('Short');  // Only 5 chars

      const request: TestRequest = {
        prompt: 'Create a genre',
        bookLanguage: 'en',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
          },
        },
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      expect(result).toBe('Create a genre');
    });

    it('returns user instruction when formatted context is empty', () => {
      mockFormatBookContext.mockReturnValue('');

      const request: TestRequest = {
        prompt: 'Create a genre',
        bookLanguage: 'en',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
          },
        },
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      expect(result).toBe('Create a genre');
    });

    it('returns user instruction when formatted context is whitespace only', () => {
      mockFormatBookContext.mockReturnValue('   \n   \t   ');

      const request: TestRequest = {
        prompt: 'Create a genre',
        bookLanguage: 'en',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
          },
        },
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      expect(result).toBe('Create a genre');
    });

    it('combines user instruction with book context when context is meaningful', () => {
      const request: TestRequest = {
        prompt: 'Create a fantasy genre',
        bookLanguage: 'en',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
            genre: 'Fantasy',
          },
        },
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      // New format: User instruction wrapped in BENUTZERANWEISUNG header
      // Leading newlines ensure header starts on new line after userTemplate text
      expect(result).toBe('\n\n## BENUTZERANWEISUNG\n**Create a fantasy genre**\n\nGenre: Fantasy\nSetting: Medieval kingdom');
    });

    it('calls extractContextData with correct parameters', () => {
      const request: TestRequest = {
        prompt: 'Create a genre',
        bookLanguage: 'de',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
          },
        },
      };

      useCase.exposedBuildEnrichedPrompt(request);

      expect(mockExtractContextData).toHaveBeenCalledWith({
        scribomateBookData: request.scribomateBookData,
        userInstruction: 'Create a genre',
      });
    });

    it('calls formatBookContext with extracted bookContext', () => {
      const extractedBookContext = {
        genre: 'Sci-Fi',
        setting: 'Space station',
      };

      mockExtractContextData.mockReturnValue({
        userInstruction: 'Test',
        bookContext: extractedBookContext,
      });

      const request: TestRequest = {
        prompt: 'Create a genre',
        bookLanguage: 'en',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
          },
        },
      };

      useCase.exposedBuildEnrichedPrompt(request);

      expect(mockFormatBookContext).toHaveBeenCalledWith(extractedBookContext);
    });

    it('handles exactly 20 character context (MIN_BOOK_CONTEXT_LENGTH boundary)', () => {
      // Exactly 20 characters - should be included
      mockFormatBookContext.mockReturnValue('12345678901234567890');

      const request: TestRequest = {
        prompt: 'Create a genre',
        bookLanguage: 'en',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
          },
        },
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      // 20 chars after trim is >= 20, so context should be included
      // New format: User instruction wrapped in BENUTZERANWEISUNG header
      // Leading newlines ensure header starts on new line after userTemplate text
      expect(result).toBe('\n\n## BENUTZERANWEISUNG\n**Create a genre**\n\n12345678901234567890');
    });

    it('handles 19 character context (below MIN_BOOK_CONTEXT_LENGTH)', () => {
      // 19 characters - should NOT be included
      mockFormatBookContext.mockReturnValue('1234567890123456789');

      const request: TestRequest = {
        prompt: 'Create a genre',
        bookLanguage: 'en',
        scribomateBookData: {
          book: {
            bookType: 'Roman',
          },
        },
      };

      const result = useCase.exposedBuildEnrichedPrompt(request);

      // 19 chars < 20, so only user instruction is returned
      expect(result).toBe('Create a genre');
    });
  });

  // -----------------------------------------------------------------
  // Inheritance tests
  // -----------------------------------------------------------------
  describe('Inheritance', () => {
    it('inherits getEntityName pattern from EntityCreatorBaseUseCase', () => {
      expect(useCase.testEntityName).toBe('genre');
    });

    it('inherits locale management from EntityCreatorBaseUseCase', () => {
      // Default should be 'de'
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

      expect(systemMessage).toBe('Mock system message');
      expect(mockBuildPrompt).toHaveBeenCalledWith(
        expect.objectContaining({
          entityName: 'genre',
        })
      );
    });

    it('can use getUserTemplate from parent', () => {
      const template = useCase['getUserTemplate']();
      const result = template('test input');

      expect(result).toBe('Template: test input');
    });

    it('can use getFormattedUserMessage from parent (Pattern C)', () => {
      const result = useCase['getFormattedUserMessage']('raw context');

      expect(result).toBe('Template: raw context');
    });
  });
});
