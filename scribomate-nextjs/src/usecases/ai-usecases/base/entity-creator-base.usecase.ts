/**
 * EntityCreatorBaseUseCase
 *
 * Unified base class for all entity creation use cases (Book Creator and Section Creator).
 * Consolidates ~50% duplicate code between BookCreatorBaseUseCase and SectionCreatorBaseUseCase.
 *
 * Hierarchy:
 * ScribomateBaseAIUseCase (LLM-Middleware Integration)
 *   ↓
 * EntityCreatorBaseUseCase (THIS - shared patterns)
 *   ↓
 * ├── BookCreatorBaseUseCase (Book entities: genre, character, setting, etc.)
 * └── SectionCreatorBaseUseCase (Section wizard: beats, drafts, critique, etc.)
 *
 * Pattern C Implementation:
 * - formatUserMessage() → returns RAW context (no template)
 * - getFormattedUserMessage() → applies template ONCE
 */
import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from './scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { ModelParameterOverrides } from '@loonylabs/llm-middleware';
import { PromptBuilderService } from '@/lib/ai/services/prompt-builder.service';
import type { Locale } from '@/lib/ai/schemas/types';
import type { UseCase } from '@/shared/config/model-availability.config';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { getMaxTokensForUseCase } from '@/shared/config/usecase.config';
import { getModelConfigCached } from '@/lib/quota/model-config-cache';

/** Default max tokens — used when no domain config override is provided */
const DEFAULT_MAX_TOKENS = 16384;

/**
 * Base request interface for all entity creation use cases.
 * Subclasses extend this with specific fields.
 */
export interface BaseEntityCreatorRequest extends BaseAIRequest<string | object> {
  prompt: string | object;
  scribomateBookData?: any;
  bookLanguage?: Locale;
}

/**
 * Abstract base class for all entity creation use cases.
 *
 * Provides:
 * - Locale management (_currentLocale, currentRequest)
 * - System message generation via PromptBuilderService
 * - User template generation via PromptBuilderService
 * - Pattern C: Template application in getFormattedUserMessage()
 *
 * Subclasses must implement:
 * - getEntityName(): The prompt entity name ('genre', 'beats', etc.)
 * - createResult(): Use-case specific response parsing
 * - getFallbackSystemMessage(): Locale-aware fallback system message
 */
export abstract class EntityCreatorBaseUseCase<
  TRequest extends BaseEntityCreatorRequest,
  TResult extends BaseAIResult
> extends ScribomateBaseAIUseCase<string | object, TRequest, TResult> {

  /**
   * Abstract: UseCase identifier for config lookup.
   * Used to retrieve maxTokens and other configuration from USE_CASE_CONFIG.
   */
  abstract readonly useCase: UseCase;

  /**
   * Current locale for this request - set in execute()
   */
  protected _currentLocale: Locale = 'de';

  /**
   * Reference to current request - set in execute()
   */
  protected currentRequest?: TRequest;

  /**
   * Default system message (overridden by getSystemMessage)
   */
  protected readonly systemMessage: string = '';

  /**
   * Parse error from createResult() — set instead of throwing so that the
   * library's execute() completes normally and token usage is preserved.
   * The retry loop in execute() checks this flag after each attempt.
   * Subclasses set this in their createResult() catch block.
   */
  protected _lastParseError?: string;

  /**
   * Override in domain base classes to provide domain-specific maxTokens.
   * Default returns DEFAULT_MAX_TOKENS (16384).
   */
  protected getUseCaseMaxTokens(): number {
    return getMaxTokensForUseCase(this.useCase);
  }

  /**
   * Override in domain base classes to provide domain-specific retry count.
   * Default returns 0 (no retry).
   */
  protected getUseCaseRetries(): number {
    return 0;
  }

  /**
   * Override in domain base classes to provide the retry escalation TIER.
   * Default returns undefined (use the same model as the original request).
   * The tier is resolved to a concrete model at runtime in execute() via
   * ModelConfigService — keeping the config tier-based so a
   * future model swap needs no code change.
   */
  protected getUseCaseRetryTier(): SimpleTier | undefined {
    return undefined;
  }

  /**
   * Abstract: Get the entity name for PromptBuilderService.
   * Returns entity identifier like 'genre', 'character', 'beats', 'drafts', etc.
   */
  protected abstract getEntityName(): string;

  /**
   * Abstract: Get fallback system message when PromptBuilderService fails.
   */
  protected abstract getFallbackSystemMessage(locale: Locale): string;

  /**
   * Override execute to capture bookLanguage and currentRequest.
   * This pattern is shared across ALL entity creation use cases.
   *
   * When retries > 0 in UseCase config, wraps super.execute() in a retry loop
   * with exponential backoff. This replaces silent fallback patterns —
   * if createResult() signals a parse error (via _lastParseError), the LLM call
   * is retried instead of returning a generic fallback result.
   *
   * Token tracking: createResult() does NOT throw on parse errors — it sets
   * _lastParseError and returns a shell result. This ensures the library's
   * execute() completes normally and token usage data is preserved. The retry
   * loop accumulates tokens + costs from all failed attempts and adds them to
   * the final successful result, so commit_credits bills everything correctly.
   */
  public override async execute(request: TRequest): Promise<TResult> {
    this._currentLocale = request.bookLanguage || 'de';
    this.currentRequest = request;

    const retries = this.getUseCaseRetries();

    if (retries > 0) {
      // Resolve the retry escalation tier → concrete model ONCE before the loop.
      // Tier-based (not hardcoded model name) so model swaps need no code change.
      const retryTier = this.getUseCaseRetryTier();
      const retryModel = retryTier
        ? (await (await getModelConfigCached()).getDefaultModelForTier('llm', retryTier)) ?? undefined
        : undefined;
      const maxAttempts = retries + 1; // retries=2 means 3 total attempts

      // Accumulate tokens + cost from failed attempts for correct billing
      let accumulatedInputTokens = 0;
      let accumulatedOutputTokens = 0;
      let accumulatedReasoningTokens = 0;
      let accumulatedCacheReadTokens = 0;
      let accumulatedCostDollars = 0;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        this._lastParseError = undefined; // Reset flag

        // On retry: use retryModel if configured, otherwise keep original model
        const attemptRequest = (attempt > 1 && retryModel)
          ? { ...request, model: retryModel } as TRequest
          : request;

        const result = await super.execute(attemptRequest);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ext = result as any;

        if (this._lastParseError) {
          // createResult() signaled a parse failure — accumulate tokens from this attempt
          accumulatedInputTokens += ext.inputTokens ?? 0;
          accumulatedOutputTokens += ext.outputTokens ?? 0;
          accumulatedReasoningTokens += ext.reasoningTokens ?? 0;
          accumulatedCacheReadTokens += ext.cacheReadTokens ?? 0;
          accumulatedCostDollars += ext.costDollars ?? 0;

          if (attempt < maxAttempts) {
            const backoffMs = 1000 * Math.pow(2, attempt - 1);
            const modelInfo = retryModel ? `, switching to ${retryModel}` : '';
            logger.warn(
              `[UseCase][${this.useCase}] Attempt ${attempt}/${maxAttempts} parse failed, retrying in ${backoffMs}ms${modelInfo}: ${this._lastParseError}`,
              {
                context: this.constructor.name,
                metadata: {
                  attempt, maxAttempts, backoffMs, retryModel,
                  attemptTokens: { input: ext.inputTokens, output: ext.outputTokens },
                },
              }
            );
            await new Promise((resolve) => setTimeout(resolve, backoffMs));
          } else {
            // All attempts failed — throw with accumulated token info in the error
            logger.error(
              `[UseCase][${this.useCase}] All ${maxAttempts} attempts failed: ${this._lastParseError}`,
              {
                context: this.constructor.name,
                metadata: {
                  attempt, maxAttempts,
                  totalTokensConsumed: {
                    input: accumulatedInputTokens,
                    output: accumulatedOutputTokens,
                  },
                },
              }
            );
            throw new Error(
              `[${this.useCase}] All ${maxAttempts} attempts failed to parse LLM response: ${this._lastParseError}`
            );
          }
        } else {
          // Success! Add accumulated tokens from failed attempts to the final result
          if (accumulatedInputTokens > 0 || accumulatedOutputTokens > 0) {
            ext.inputTokens = (ext.inputTokens ?? 0) + accumulatedInputTokens;
            ext.outputTokens = (ext.outputTokens ?? 0) + accumulatedOutputTokens;
            ext.reasoningTokens = (ext.reasoningTokens ?? 0) + accumulatedReasoningTokens;
            ext.cacheReadTokens = (ext.cacheReadTokens ?? 0) + accumulatedCacheReadTokens;
            ext.costDollars = (ext.costDollars ?? 0) + accumulatedCostDollars;

            logger.info(
              `[UseCase][${this.useCase}] Succeeded on attempt ${attempt}/${maxAttempts}, billing includes ${attempt - 1} failed attempt(s)`,
              {
                context: this.constructor.name,
                metadata: {
                  accumulatedFromRetries: {
                    inputTokens: accumulatedInputTokens,
                    outputTokens: accumulatedOutputTokens,
                    costDollars: accumulatedCostDollars,
                  },
                },
              }
            );
          }
          return result;
        }
      }

      // Unreachable — TypeScript needs this
      throw new Error(`Unreachable: retry loop exited without return for ${this.useCase}`);
    }

    return super.execute(request);
  }

  /**
   * Get maxTokens from domain config via virtual method.
   * Domain base classes override getUseCaseMaxTokens() to provide values
   * from their respective domain exec config files.
   * Provider-agnostic (llm-middleware v2.7.0+)
   */
  protected getParameterOverrides(): ModelParameterOverrides {
    return {
      maxTokens: this.getUseCaseMaxTokens(),
    };
  }

  /**
   * Build localized system message using PromptBuilderService.
   * Parametrized by getEntityName().
   */
  protected override getSystemMessage(request?: TRequest): string {
    const bookType = this.extractBookType(request);
    const locale = request?.bookLanguage || this._currentLocale;
    const entityName = this.getEntityName();

    try {
      const { systemMessage } = PromptBuilderService.buildPrompt({
        entityName,
        locale,
        userInput: '',
        bookType,
      });
      return systemMessage;
    } catch (error) {
      // If the subclass overrides getFallbackSystemMessage, the registry-
      // lookup-miss is intentional (Pattern B: inline-prompt builder owns
      // the system message). Log as DEBUG. Otherwise it's a real
      // configuration error — ERROR remains.
      const usesInlineFallback =
        this.getFallbackSystemMessage !==
        EntityCreatorBaseUseCase.prototype.getFallbackSystemMessage;
      const level = usesInlineFallback ? 'debug' : 'error';
      logger[level](`Failed to build ${entityName} system message`, {
        context: this.constructor.name,
        metadata: { locale, bookType, error: error instanceof Error ? error.message : 'Unknown error' }
      });
      return this.getFallbackSystemMessage(locale);
    }
  }

  /**
   * Build localized user template using PromptBuilderService.
   * Parametrized by getEntityName().
   */
  protected getUserTemplate(): (formattedPrompt: string) => string {
    const locale = this._currentLocale;
    const entityName = this.getEntityName();

    try {
      const { userMessage: templateWithPlaceholder } = PromptBuilderService.buildPrompt({
        entityName,
        locale,
        userInput: '__USER_INPUT__',
      });

      return (formattedPrompt: string) => {
        return templateWithPlaceholder.replace('__USER_INPUT__', formattedPrompt);
      };
    } catch (error) {
      // Same Pattern-B-detection as above: subclass with inline-fallback
      // → DEBUG. Stock subclass without override → WARN (template missing
      // is a real configuration mismatch).
      const usesInlineFallback =
        this.getFallbackSystemMessage !==
        EntityCreatorBaseUseCase.prototype.getFallbackSystemMessage;
      const level = usesInlineFallback ? 'debug' : 'warn';
      logger[level](`Using fallback user template for ${entityName}`, {
        context: this.constructor.name,
        metadata: { locale, error: error instanceof Error ? error.message : 'Unknown error' }
      });
      return (formattedPrompt: string) => formattedPrompt;
    }
  }

  /**
   * Pattern C: Apply template to raw context.
   * This method wraps formatUserMessage() output with the template.
   */
  protected getFormattedUserMessage(userMessage: string): string {
    return this.getUserTemplate()(userMessage);
  }
}

// Re-export base types for convenience
export { type Locale } from '@/lib/ai/schemas/types';
export type { UseCase } from '@/shared/config/model-availability.config';
export { DEFAULT_MAX_TOKENS };
