/**
 * GenerateMomentImagePromptUseCase
 *
 * Transforms extracted moment data into optimized, narrative TTI prompts.
 * This is a preprocessing step before image generation that applies TTI best practices:
 * - Converts dynamic scene descriptions to static frozen moments
 * - Weaves character visual descriptions naturally into the scene
 * - Creates flowing narrative prose instead of fragmented bullet points
 * - Integrates style and atmosphere into the description
 *
 * The output prompt does NOT include character reference headers - those are
 * added at runtime by the image generation route.
 *
 * Pattern: Extends IllustrationBaseUseCase (which extends EntityCreatorBaseUseCase)
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getGenerateMomentImagePromptSystemMessage,
  buildGenerateMomentImagePromptUserMessage,
} from '@/lib/ai/prompts/illustration';
import type {
  GenerateMomentImagePromptInput,
  GenerateMomentImagePromptResult,
} from '@/shared/types/tti.usecase.types';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

/**
 * Request interface for the UseCase.
 * Extends IllustrationBaseRequest with specific input type.
 */
export interface GenerateMomentImagePromptRequest extends IllustrationBaseRequest {
  prompt: GenerateMomentImagePromptInput;
  model?: string;
}

/**
 * Result interface from the UseCase.
 * Extends BaseAIResult with the optimized prompt.
 */
export interface GenerateMomentImagePromptUseCaseResult extends BaseAIResult {
  /** The optimized, narrative TTI prompt (WITHOUT character reference header) */
  prompt: string;
  /** Character names mentioned in the prompt */
  mentionedCharacters: string[];
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

/**
 * UseCase for generating optimized moment image prompts.
 */
export class GenerateMomentImagePromptUseCase extends IllustrationBaseUseCase<
  GenerateMomentImagePromptRequest,
  GenerateMomentImagePromptUseCaseResult
> {
  readonly useCase: UseCase = 'illustration-generate-moment-prompt';

  /**
   * Entity name for PromptBuilderService (required by EntityCreatorBaseUseCase).
   */
  protected getEntityName(): string {
    return 'illustration-generate-moment-prompt';
  }

  /**
   * System message for the LLM.
   */
  protected override getSystemMessage(): string {
    return getGenerateMomentImagePromptSystemMessage();
  }

  /**
   * Fallback system message (required by EntityCreatorBaseUseCase).
   */
  protected override getFallbackSystemMessage(): string {
    return 'You are an expert at creating visual prompts for book illustrations.';
  }

  /**
   * Format the user message from the input.
   * Note: input is the prompt value (GenerateMomentImagePromptInput), not the request.
   */
  protected formatUserMessage(input: GenerateMomentImagePromptInput): string {
    logger.debug('[GenerateMomentImagePrompt] Formatting prompt with input context', {
      context: 'formatUserMessage',
      metadata: {
        hasLocation: !!input.sceneLocation,
        hasCameraPerspective: !!input.cameraPerspective,
        cameraPerspective: input.cameraPerspective,
      }
    });
    return buildGenerateMomentImagePromptUserMessage(input);
  }

  /**
   * Parse LLM response into structured result.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateMomentImagePromptUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent) as GenerateMomentImagePromptResult;

      // Validate required field
      if (!parsed.prompt) {
        throw new Error('Invalid response: missing prompt field');
      }

      // Trim prompt if too long (TTI models have limits)
      let finalPrompt = parsed.prompt;
      if (finalPrompt.length > 1500) {
        finalPrompt = finalPrompt.substring(0, 1500);
        logger.warn('[GenerateMomentImagePrompt] Prompt trimmed to 1500 chars', {
          context: 'createResult',
          metadata: { originalLength: parsed.prompt.length }
        });
      }

      logger.info('[GenerateMomentImagePrompt] Generated optimized prompt', {
        context: 'createResult',
        metadata: {
          promptLength: finalPrompt.length,
          mentionedCharacterCount: parsed.mentionedCharacters?.length || 0,
        }
      });

      return {
        generatedContent: content,
        prompt: finalPrompt,
        mentionedCharacters: parsed.mentionedCharacters || [],
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown';
      logger.error('[GenerateMomentImagePrompt] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        }
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Moment image prompt generation failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        prompt: '',
        mentionedCharacters: [],
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    }
  }
}

// Singleton instance for convenience
export const generateMomentImagePromptUseCase = new GenerateMomentImagePromptUseCase();
