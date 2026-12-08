/**
 * GenerateCharacterImagePromptUseCase
 *
 * Transforms a character's visual description into an optimized, single-character
 * TTI prompt via LLM preprocessing. This ensures:
 * - Only the target character is described (no other characters/companions)
 * - Style is derived from style tags, not hardcoded genre assumptions
 * - The prompt follows TTI best practices for portrait generation
 *
 * Pattern: Extends IllustrationBaseUseCase (which extends EntityCreatorBaseUseCase)
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getGenerateCharacterImagePromptSystemMessage,
  buildGenerateCharacterImagePromptUserMessage,
  type GenerateCharacterImagePromptInput,
} from '@/lib/ai/prompts/illustration/generate-character-image-prompt.prompts';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface GenerateCharacterImagePromptRequest extends IllustrationBaseRequest {
  prompt: GenerateCharacterImagePromptInput;
  model?: string;
}

export interface GenerateCharacterImagePromptResult extends BaseAIResult {
  /** The optimized, single-character portrait prompt */
  prompt: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

export class GenerateCharacterImagePromptUseCase extends IllustrationBaseUseCase<
  GenerateCharacterImagePromptRequest,
  GenerateCharacterImagePromptResult
> {
  readonly useCase: UseCase = 'illustration-generate-character-prompt';

  protected getEntityName(): string {
    return 'illustration-generate-character-prompt';
  }

  protected override getSystemMessage(): string {
    return getGenerateCharacterImagePromptSystemMessage();
  }

  protected override getFallbackSystemMessage(): string {
    return 'You are an expert at creating visual prompts for character portrait illustrations.';
  }

  protected formatUserMessage(input: GenerateCharacterImagePromptInput): string {
    return buildGenerateCharacterImagePromptUserMessage(input);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateCharacterImagePromptResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent) as { prompt: string };

      if (!parsed.prompt) {
        throw new Error('Invalid response: missing prompt field');
      }

      let finalPrompt = parsed.prompt;
      if (finalPrompt.length > 1500) {
        finalPrompt = finalPrompt.substring(0, 1500);
        logger.warn('[GenerateCharacterImagePrompt] Prompt trimmed to 1500 chars', {
          context: 'createResult',
          metadata: { originalLength: parsed.prompt.length },
        });
      }

      logger.info('[GenerateCharacterImagePrompt] Generated optimized prompt', {
        context: 'createResult',
        metadata: { promptLength: finalPrompt.length },
      });

      return {
        generatedContent: content,
        prompt: finalPrompt,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      logger.error('[GenerateCharacterImagePrompt] Failed to parse response', {
        context: 'createResult',
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown',
          contentPreview: content.substring(0, 300),
        },
      });

      // Fallback: use raw content
      return {
        generatedContent: content,
        prompt: this.extractPromptFromContent(content),
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    }
  }

  private extractPromptFromContent(content: string): string {
    const promptMatch = content.match(/"prompt"\s*:\s*"([^"]+)"/);
    if (promptMatch && promptMatch[1]) {
      return promptMatch[1].substring(0, 1500);
    }

    const cleanContent = content
      .replace(/[{}"[\]]/g, '')
      .replace(/\n+/g, ' ')
      .trim();

    return cleanContent.substring(0, 500) || 'A detailed character portrait illustration';
  }
}

export const generateCharacterImagePromptUseCase = new GenerateCharacterImagePromptUseCase();
