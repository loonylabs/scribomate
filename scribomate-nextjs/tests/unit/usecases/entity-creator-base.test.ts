/**
 * EntityCreatorBaseUseCase Unit Tests
 *
 * Tests the unified base class for all entity creation use cases.
 * Since EntityCreatorBaseUseCase is abstract, we create a concrete
 * test implementation for testing.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  EntityCreatorBaseUseCase,
  BaseEntityCreatorRequest,
  type Locale,
  type UseCase,
} from '@/usecases/ai-usecases/base/entity-creator-base.usecase';
import { BaseAIResult } from '@/usecases/ai-usecases/base/scribomate-base-ai.usecase';
import {
  DEFAULT_SYSTEM_MESSAGE,
  DEFAULT_USER_MESSAGE_TEMPLATE,
} from './mocks/prompt-builder.mock';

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

// Mock model-availability config (used by entity-creator-base via virtual methods)
// EntityCreatorBaseUseCase no longer calls getMaxTokensForUseCase directly —
// it uses virtual getUseCaseMaxTokens() which defaults to DEFAULT_MAX_TOKENS.
//
// IMPORTANT: usecase.config.ts (loaded transitively) iterates
// `USE_CASE_MODEL_CONFIG` at module-load via `Object.entries(...)` — if the
// mock omits the export entirely, that iteration throws TypeError and
// CORRUPTS the require-cache of `@/shared/config/usecase.config` for the
// whole vitest pool worker. Every downstream test (auth-mocks, route
// handlers, …) inheriting the cache then sees inconsistent module state →
// 401-tests pass through with 200, etc. (Symptom: this file passing in
// isolation but unrelated tests failing in `test:changed`.)
//
// Provide an empty `USE_CASE_MODEL_CONFIG: {}` — `buildUseCaseConfig()`
// just iterates nothing, downstream `getMaxTokensForUseCase()` falls back
// to `DEFAULT_MAX_TOKENS` for every UseCase (which is what the assertions
// in this file expect anyway).
vi.mock('@/shared/config/model-availability.config', () => ({
  DEFAULT_MAX_TOKENS: 16384,
  USE_CASE_MODEL_CONFIG: {},
  getDefaultTemperatureForUseCase: vi.fn(() => 'balanced'),
  getDefaultReasoningEffortForUseCase: vi.fn(() => 'low'),
}));

// Mock BookContextRequestParser
vi.mock('@/shared/utils/request-parser/BookContextRequestParser', () => ({
  BookContextRequestParser: {
    parseRequest: vi.fn(() => 'Parsed request'),
    extractContextData: vi.fn(() => ({
      userInstruction: 'Test instruction',
      bookContext: { genre: 'Fantasy' },
    })),
    formatBookContext: vi.fn(() => 'Genre: Fantasy'),
  },
}));

// -----------------------------------------------------------------
// Test Implementation of EntityCreatorBaseUseCase
// -----------------------------------------------------------------

interface TestRequest extends BaseEntityCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

interface TestResult extends BaseAIResult {
  generatedContent: string;
  items: string[];
}

class TestEntityCreatorUseCase extends EntityCreatorBaseUseCase<TestRequest, TestResult> {
  public readonly testEntityName: string;
  public readonly testFallbackMessage: string;
  public readonly useCase: UseCase;

  constructor(
    entityName: string = 'test-entity',
    fallbackMessage: string = 'Test fallback message',
    useCaseId: UseCase = 'generate-genre'
  ) {
    super();
    this.testEntityName = entityName;
    this.testFallbackMessage = fallbackMessage;
    this.useCase = useCaseId;
  }

  protected getEntityName(): string {
    return this.testEntityName;
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? `${this.testFallbackMessage} (DE)`
      : `${this.testFallbackMessage} (EN)`;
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
  public exposedGetSystemMessage(request?: TestRequest): string {
    return this.getSystemMessage(request);
  }

  public exposedGetUserTemplate(): (formattedPrompt: string) => string {
    return this.getUserTemplate();
  }

  public exposedGetFormattedUserMessage(userMessage: string): string {
    return this.getFormattedUserMessage(userMessage);
  }

  public exposedGetParameterOverrides() {
    return this.getParameterOverrides();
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

describe('EntityCreatorBaseUseCase', () => {
  let useCase: TestEntityCreatorUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new TestEntityCreatorUseCase('genre', 'Genre fallback');

    // Default mock setup
    mockBuildPrompt.mockReturnValue({
      systemMessage: DEFAULT_SYSTEM_MESSAGE,
      userMessage: DEFAULT_USER_MESSAGE_TEMPLATE,
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  // -----------------------------------------------------------------
  // getEntityName() tests
  // -----------------------------------------------------------------
  describe('getEntityName()', () => {
    it('returns the entity name set in constructor', () => {
      const genreUseCase = new TestEntityCreatorUseCase('genre');
      expect(genreUseCase.testEntityName).toBe('genre');

      const characterUseCase = new TestEntityCreatorUseCase('character');
      expect(characterUseCase.testEntityName).toBe('character');
    });
  });

  // -----------------------------------------------------------------
  // getFallbackSystemMessage() tests
  // -----------------------------------------------------------------
  describe('getFallbackSystemMessage()', () => {
    it('returns German fallback for de locale', () => {
      const message = useCase['getFallbackSystemMessage']('de');
      expect(message).toBe('Genre fallback (DE)');
    });

    it('returns English fallback for en locale', () => {
      const message = useCase['getFallbackSystemMessage']('en');
      expect(message).toBe('Genre fallback (EN)');
    });
  });

  // -----------------------------------------------------------------
  // getParameterOverrides() tests
  // -----------------------------------------------------------------
  describe('getParameterOverrides()', () => {
    it('returns DEFAULT_MAX_TOKENS (16384) via getUseCaseMaxTokens() virtual method', () => {
      const genreUseCase = new TestEntityCreatorUseCase('genre', 'Genre fallback', 'generate-genre');
      const overrides = genreUseCase.exposedGetParameterOverrides();

      expect(overrides).toEqual({ maxTokens: 16384 });
    });

    it('returns DEFAULT_MAX_TOKENS for illustration-extract-characters (domain override provided by IllustrationBaseUseCase)', () => {
      // EntityCreatorBaseUseCase always returns DEFAULT_MAX_TOKENS.
      // Domain-specific values (e.g. 10240 for illustration) are provided via
      // getUseCaseMaxTokens() overrides in IllustrationBaseUseCase, not here.
      const illustrationUseCase = new TestEntityCreatorUseCase(
        'illustration',
        'Illustration fallback',
        'illustration-extract-characters'
      );
      const overrides = illustrationUseCase.exposedGetParameterOverrides();

      expect(overrides).toEqual({ maxTokens: 16384 });
    });

    it('returns DEFAULT_MAX_TOKENS for generate-synonyms (direct ScribomateBaseAIUseCase subclass handles its own maxTokens)', () => {
      // EntityCreatorBaseUseCase always returns DEFAULT_MAX_TOKENS.
      // generate-synonyms (CreateSynonymSuggestionUseCase) extends ScribomateBaseAIUseCase
      // directly and sets maxTokens: 2048 in its own getParameterOverrides().
      const synonymUseCase = new TestEntityCreatorUseCase(
        'synonyms',
        'Synonyms fallback',
        'generate-synonyms'
      );
      const overrides = synonymUseCase.exposedGetParameterOverrides();

      expect(overrides).toEqual({ maxTokens: 16384 });
    });

    it('returns consistent value across multiple calls', () => {
      const overrides1 = useCase.exposedGetParameterOverrides();
      const overrides2 = useCase.exposedGetParameterOverrides();

      expect(overrides1).toEqual(overrides2);
    });
  });

  // -----------------------------------------------------------------
  // getSystemMessage() tests
  // -----------------------------------------------------------------
  describe('getSystemMessage()', () => {
    it('calls PromptBuilderService.buildPrompt with correct entityName', () => {
      useCase.exposedGetSystemMessage();

      expect(mockBuildPrompt).toHaveBeenCalledWith(
        expect.objectContaining({
          entityName: 'genre',
        })
      );
    });

    it('passes locale to PromptBuilderService', () => {
      const request: TestRequest = {
        prompt: 'Test prompt',
        bookLanguage: 'en',
      };

      useCase.exposedGetSystemMessage(request);

      expect(mockBuildPrompt).toHaveBeenCalledWith(
        expect.objectContaining({
          locale: 'en',
        })
      );
    });

    it('returns system message from PromptBuilderService', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'Custom system message',
        userMessage: 'Template',
      });

      const result = useCase.exposedGetSystemMessage();

      expect(result).toBe('Custom system message');
    });

    it('falls back to getFallbackSystemMessage on error', () => {
      mockBuildPrompt.mockImplementation(() => {
        throw new Error('Service unavailable');
      });

      const result = useCase.exposedGetSystemMessage();

      // Default locale is 'de'
      expect(result).toBe('Genre fallback (DE)');
    });

    it('uses request locale for fallback message', () => {
      mockBuildPrompt.mockImplementation(() => {
        throw new Error('Service unavailable');
      });

      const request: TestRequest = {
        prompt: 'Test',
        bookLanguage: 'en',
      };

      const result = useCase.exposedGetSystemMessage(request);

      expect(result).toBe('Genre fallback (EN)');
    });
  });

  // -----------------------------------------------------------------
  // getUserTemplate() tests
  // -----------------------------------------------------------------
  describe('getUserTemplate()', () => {
    it('returns a function', () => {
      const template = useCase.exposedGetUserTemplate();

      expect(typeof template).toBe('function');
    });

    it('returned function replaces __USER_INPUT__ placeholder', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'Create a __USER_INPUT__ for the story',
      });

      const template = useCase.exposedGetUserTemplate();
      const result = template('dragon character');

      expect(result).toBe('Create a dragon character for the story');
    });

    it('returns identity function on PromptBuilderService error', () => {
      mockBuildPrompt.mockImplementation(() => {
        throw new Error('Service unavailable');
      });

      const template = useCase.exposedGetUserTemplate();
      const input = 'Raw user input';
      const result = template(input);

      expect(result).toBe(input);
    });

    it('handles template without placeholder', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'Fixed template without placeholder',
      });

      const template = useCase.exposedGetUserTemplate();
      const result = template('user input');

      // Should return template unchanged (no placeholder to replace)
      expect(result).toBe('Fixed template without placeholder');
    });
  });

  // -----------------------------------------------------------------
  // getFormattedUserMessage() tests
  // -----------------------------------------------------------------
  describe('getFormattedUserMessage()', () => {
    it('applies template to user message (Pattern C)', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'Template prefix: __USER_INPUT__ - Template suffix',
      });

      const result = useCase.exposedGetFormattedUserMessage('My content');

      expect(result).toBe('Template prefix: My content - Template suffix');
    });

    it('preserves special characters in user message', () => {
      mockBuildPrompt.mockReturnValue({
        systemMessage: 'System',
        userMessage: 'Request: __USER_INPUT__',
      });

      const input = 'Content with "quotes" and <tags>';
      const result = useCase.exposedGetFormattedUserMessage(input);

      expect(result).toBe(`Request: ${input}`);
    });
  });

  // -----------------------------------------------------------------
  // Locale management tests
  // -----------------------------------------------------------------
  describe('Locale management', () => {
    it('defaults _currentLocale to "de"', () => {
      const freshUseCase = new TestEntityCreatorUseCase();

      expect(freshUseCase.exposedCurrentLocale).toBe('de');
    });

    it('defaults currentRequest to undefined', () => {
      const freshUseCase = new TestEntityCreatorUseCase();

      expect(freshUseCase.exposedCurrentRequest).toBeUndefined();
    });
  });

  // -----------------------------------------------------------------
  // Entity name parametrization tests
  // -----------------------------------------------------------------
  describe('Entity name parametrization', () => {
    const testCases = [
      { entityName: 'genre', expectedCalls: 1 },
      { entityName: 'character', expectedCalls: 1 },
      { entityName: 'setting', expectedCalls: 1 },
      { entityName: 'beats', expectedCalls: 1 },
      { entityName: 'drafts', expectedCalls: 1 },
    ];

    testCases.forEach(({ entityName }) => {
      it(`passes "${entityName}" to PromptBuilderService`, () => {
        const specificUseCase = new TestEntityCreatorUseCase(entityName);

        specificUseCase.exposedGetSystemMessage();

        expect(mockBuildPrompt).toHaveBeenCalledWith(
          expect.objectContaining({
            entityName,
          })
        );
      });
    });
  });
});
