/**
 * ComposeMomentRefPromptUseCase
 *
 * Intelligently composes a TTI prompt when a reference image is used.
 * Takes ALL inputs (section text, moment description, selected/deselected ref elements,
 * characters, style) and produces a single, well-composed prompt that correctly
 * integrates TRANSFER/EXCLUDE/NEW element semantics.
 *
 * Replaces both the preprocessing step AND the crude concatenation when a ref image is used.
 * Non-ref flow stays 100% unchanged (uses GenerateMomentImagePromptUseCase).
 *
 * Pattern: Extends IllustrationBaseUseCase (which extends EntityCreatorBaseUseCase)
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getComposeMomentRefPromptSystemMessage,
  buildComposeMomentRefPromptUserMessage,
} from '@/lib/ai/prompts/illustration';
import type { ComposeMomentRefPromptInput } from '@/shared/types/tti.usecase.types';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface ComposeMomentRefPromptRequest extends IllustrationBaseRequest {
  prompt: ComposeMomentRefPromptInput;
  model?: string;
}

export interface ComposeMomentRefPromptUseCaseResult extends BaseAIResult {
  /** The composed, narrative TTI prompt */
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

export class ComposeMomentRefPromptUseCase extends IllustrationBaseUseCase<
  ComposeMomentRefPromptRequest,
  ComposeMomentRefPromptUseCaseResult
> {
  readonly useCase: UseCase = 'illustration-compose-moment-ref-prompt';

  protected getEntityName(): string {
    return 'illustration-compose-moment-ref-prompt';
  }

  protected override getSystemMessage(): string {
    return getComposeMomentRefPromptSystemMessage();
  }

  protected override getFallbackSystemMessage(): string {
    return 'You are an expert at creating visual prompts for book illustrations with reference image consistency.';
  }

  protected formatUserMessage(input: ComposeMomentRefPromptInput): string {
    return buildComposeMomentRefPromptUserMessage(input);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ComposeMomentRefPromptUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent) as { prompt: string; mentionedCharacters?: string[] };

      if (!parsed.prompt) {
        throw new Error('Invalid response: missing prompt field');
      }

      // Trim prompt if too long (TTI models have limits)
      let finalPrompt = parsed.prompt;
      if (finalPrompt.length > 1500) {
        finalPrompt = finalPrompt.substring(0, 1500);
        logger.warn('[ComposeMomentRefPrompt] Prompt trimmed to 1500 chars', {
          context: 'createResult',
          metadata: { originalLength: parsed.prompt.length }
        });
      }

      logger.info('[ComposeMomentRefPrompt] Composed prompt with ref elements', {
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
      logger.error('[ComposeMomentRefPrompt] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        }
      });

      this._lastParseError = `Compose moment ref prompt failed to parse LLM response: ${errorMsg}`;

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
export const composeMomentRefPromptUseCase = new ComposeMomentRefPromptUseCase();
