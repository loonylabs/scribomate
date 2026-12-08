/**
 * GenerateMomentVideoPromptUseCase
 *
 * Transforms extracted moment data into optimized, cinematic TTV prompts.
 * This is a preprocessing step before video generation that applies TTV best practices:
 * - Converts static scene descriptions to cinematic sequences
 * - Adds camera motion instructions
 * - Weaves character visual descriptions with animation cues
 * - Maintains consistent style and atmosphere
 *
 * The output prompt is optimized for Google Veo and similar TTV models.
 *
 * Pattern: Extends IllustrationBaseUseCase (which extends EntityCreatorBaseUseCase)
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from '../illustration/illustration-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getGenerateMomentVideoPromptSystemMessage,
  buildGenerateMomentVideoPromptUserMessage,
} from '@/lib/ai/prompts/video';
import type {
  GenerateMomentVideoPromptInput,
  GenerateMomentVideoPromptResult,
} from '@/lib/ttv/types';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

/**
 * Request interface for the UseCase.
 * Extends IllustrationBaseRequest with specific input type.
 */
export interface GenerateMomentVideoPromptRequest extends IllustrationBaseRequest {
  prompt: GenerateMomentVideoPromptInput;
  model?: string;
}

/**
 * Result interface from the UseCase.
 * Extends BaseAIResult with the optimized prompt and motion suggestions.
 */
export interface GenerateMomentVideoPromptUseCaseResult extends BaseAIResult {
  /** The optimized, cinematic TTV prompt */
  prompt: string;
  /** Suggested camera motion */
  cameraMotion?: string;
  /** Suggested subject animation */
  subjectAnimation?: string;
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
 * UseCase for generating optimized moment video prompts.
 */
export class GenerateMomentVideoPromptUseCase extends IllustrationBaseUseCase<
  GenerateMomentVideoPromptRequest,
  GenerateMomentVideoPromptUseCaseResult
> {
  readonly useCase: UseCase = 'video-generate-moment-prompt';

  protected override getUseCaseRetries(): number { return 2; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  /**
   * Entity name for PromptBuilderService (required by EntityCreatorBaseUseCase).
   */
  protected getEntityName(): string {
    return 'video-generate-moment-prompt';
  }

  /**
   * System message for the LLM.
   */
  protected override getSystemMessage(): string {
    return getGenerateMomentVideoPromptSystemMessage();
  }

  /**
   * Fallback system message (required by EntityCreatorBaseUseCase).
   */
  protected override getFallbackSystemMessage(): string {
    return 'You are an expert at creating video prompts for animated storybook scenes.';
  }

  /**
   * Format the user message from the input.
   * Note: input is the prompt value (GenerateMomentVideoPromptInput), not the request.
   */
  protected formatUserMessage(input: GenerateMomentVideoPromptInput): string {
    return buildGenerateMomentVideoPromptUserMessage(input);
  }

  /**
   * Parse LLM response into structured result.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateMomentVideoPromptUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent) as GenerateMomentVideoPromptResult;

      // Validate required field
      if (!parsed.prompt) {
        throw new Error('Invalid response: missing prompt field');
      }

      // Trim prompt if too long (TTV models have limits)
      let finalPrompt = parsed.prompt;
      if (finalPrompt.length > 2000) {
        finalPrompt = finalPrompt.substring(0, 2000);
        logger.warn('[GenerateMomentVideoPrompt] Prompt trimmed to 2000 chars', {
          context: 'createResult',
          metadata: { originalLength: parsed.prompt.length }
        });
      }

      logger.info('[GenerateMomentVideoPrompt] Generated optimized video prompt', {
        context: 'createResult',
        metadata: {
          promptLength: finalPrompt.length,
          cameraMotion: parsed.cameraMotion,
          subjectAnimation: parsed.subjectAnimation,
          mentionedCharacterCount: parsed.mentionedCharacters?.length || 0,
        }
      });

      return {
        generatedContent: content,
        prompt: finalPrompt,
        cameraMotion: parsed.cameraMotion,
        subjectAnimation: parsed.subjectAnimation,
        mentionedCharacters: parsed.mentionedCharacters || [],
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown';
      logger.error('[GenerateMomentVideoPrompt] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        }
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Moment video prompt generation failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        prompt: '',
        cameraMotion: undefined,
        subjectAnimation: undefined,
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
export const generateMomentVideoPromptUseCase = new GenerateMomentVideoPromptUseCase();
