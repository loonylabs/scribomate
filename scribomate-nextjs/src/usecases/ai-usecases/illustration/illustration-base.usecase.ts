/**
 * IllustrationBaseUseCase
 *
 * Base class for illustration prompt generation use cases.
 * Extends EntityCreatorBaseUseCase but simplifies locale handling since
 * TTI prompts are language-agnostic (TTI models work best with English prompts).
 *
 * Hierarchy:
 * ScribomateBaseAIUseCase (LLM-Middleware Integration)
 *   ↓
 * EntityCreatorBaseUseCase (Locale management, PromptBuilderService)
 *   ↓
 * IllustrationBaseUseCase (THIS - simplified for TTI)
 *   ↓
 * ├── ExtractCharactersUnifiedUseCase (unified character extraction)
 * ├── ExtractSectionMomentsUseCase
 * └── GenerateMomentImagePromptUseCase
 */

import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import type { Locale } from '@/lib/ai/schemas/types';
import { ILLUSTRATION_EXEC_CONFIG, type IllustrationUseCase } from '@/shared/config/usecase.config.illustration';
import type { SimpleTier } from '@/shared/types/model-config.types';
import type { UseCase } from '@/shared/config/model-availability.config';

/**
 * Base request for illustration use cases.
 * Extends BaseEntityCreatorRequest but makes bookLanguage optional with 'en' default.
 */
export interface IllustrationBaseRequest extends BaseEntityCreatorRequest {
  prompt: string | object;
  bookId?: string;
  // Note: bookLanguage defaults to 'en' for TTI (see execute override)
}

/**
 * Abstract base class for illustration prompt generation use cases.
 *
 * Provides:
 * - Simplified locale handling (defaults to 'en' for TTI)
 * - JSON response processing configuration
 * - Shared fallback handling pattern
 *
 * Subclasses must implement:
 * - getEntityName(): The prompt entity name
 * - getSystemMessage(): System prompt (can override parent)
 * - formatUserMessage(): User prompt building
 * - createResult(): Response parsing
 */
export abstract class IllustrationBaseUseCase<
  TRequest extends IllustrationBaseRequest,
  TResult extends BaseAIResult
> extends EntityCreatorBaseUseCase<TRequest, TResult> {

  /**
   * Override execute to default locale to 'en' for TTI prompts.
   * TTI models (Imagen, Flux, etc.) work best with English prompts.
   */
  public override async execute(request: TRequest): Promise<TResult> {
    // Default to English for TTI - image models work best with English
    if (!request.bookLanguage) {
      request = { ...request, bookLanguage: 'en' as Locale };
    }
    return super.execute(request);
  }

  /**
   * Override to bypass PromptBuilderService for illustration prompts.
   * Illustration prompts are custom-built, not from the central registry.
   */
  protected override getSystemMessage(_request?: TRequest): string {
    // Subclasses must override this with their custom system message
    return this.getFallbackSystemMessage('en');
  }

  /**
   * Fallback system message - illustration prompts don't use locale variants.
   * This satisfies the abstract requirement from EntityCreatorBaseUseCase.
   */
  protected getFallbackSystemMessage(_locale: Locale): string {
    // Subclasses override with their specific fallback
    return 'You are an expert at analyzing stories for visual illustration.';
  }

  /**
   * Override to use identity template - we build complete messages in formatUserMessage.
   */
  protected override getUserTemplate(): (formattedPrompt: string) => string {
    return (prompt: string) => prompt;
  }

  /**
   * Configure response processing for JSON output.
   * All illustration use cases return JSON.
   */
  protected getResponseProcessingOptions() {
    return {
      extractThinkTags: true,
      extractMarkdown: true,
      validateJson: true,
      cleanJson: true,
    };
  }

  // Domain exec config overrides — look up values from ILLUSTRATION_EXEC_CONFIG
  // keyed by this.useCase. Each concrete subclass must define its useCase property.

  protected override getUseCaseMaxTokens(): number {
    return ILLUSTRATION_EXEC_CONFIG[this.useCase as IllustrationUseCase]?.maxTokens ?? super.getUseCaseMaxTokens();
  }

  protected override getUseCaseRetries(): number {
    return ILLUSTRATION_EXEC_CONFIG[this.useCase as IllustrationUseCase]?.retries ?? super.getUseCaseRetries();
  }

  protected override getUseCaseRetryTier(): SimpleTier | undefined {
    return ILLUSTRATION_EXEC_CONFIG[this.useCase as IllustrationUseCase]?.retryTier;
  }

  /**
   * Helper to clean markdown code blocks from JSON responses.
   * Common pattern across all illustration use cases.
   */
  protected cleanJsonResponse(content: string): string {
    let cleanContent = content.trim();
    if (cleanContent.startsWith('```json')) {
      cleanContent = cleanContent.slice(7);
    }
    if (cleanContent.startsWith('```')) {
      cleanContent = cleanContent.slice(3);
    }
    if (cleanContent.endsWith('```')) {
      cleanContent = cleanContent.slice(0, -3);
    }
    return cleanContent.trim();
  }
}
