/**
 * InterpolatePromptsUseCase
 *
 * Generates intermediate image prompts for smooth visual transitions.
 * Given start + end prompts and a count, produces N-1 intermediate prompts
 * via LLM text-to-text generation.
 *
 * Pattern: Extends IllustrationBaseUseCase (which extends EntityCreatorBaseUseCase)
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getInterpolatePromptsSystemMessage,
  buildInterpolatePromptsUserMessage,
  type InterpolatePromptsInput,
} from '@/lib/ai/prompts/illustration';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface InterpolatePromptsRequest extends IllustrationBaseRequest {
  prompt: InterpolatePromptsInput;
  model?: string;
}

export interface InterpolatePromptsResult extends BaseAIResult {
  /** Intermediate prompts (does NOT include start or end prompt) */
  prompts: string[];
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

export class InterpolatePromptsUseCase extends IllustrationBaseUseCase<
  InterpolatePromptsRequest,
  InterpolatePromptsResult
> {
  readonly useCase: UseCase = 'illustration-interpolate-prompts';

  protected getEntityName(): string {
    return 'illustration-interpolate-prompts';
  }

  protected override getSystemMessage(): string {
    return getInterpolatePromptsSystemMessage();
  }

  protected override getFallbackSystemMessage(): string {
    return 'You are an expert at creating smooth visual transition prompts for animated image sequences.';
  }

  protected formatUserMessage(input: InterpolatePromptsInput): string {
    return buildInterpolatePromptsUserMessage(input);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): InterpolatePromptsResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent) as { prompts: string[] };

      if (!parsed.prompts || !Array.isArray(parsed.prompts) || parsed.prompts.length === 0) {
        throw new Error('Invalid response: missing or empty prompts array');
      }

      logger.info('[InterpolatePrompts] Generated intermediate prompts', {
        context: 'createResult',
        metadata: { count: parsed.prompts.length },
      });

      return {
        generatedContent: content,
        prompts: parsed.prompts,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      logger.error('[InterpolatePrompts] Failed to parse response', {
        context: 'createResult',
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown',
          contentPreview: content.substring(0, 300),
        },
      });

      // Try to extract prompts from malformed JSON
      const prompts = this.extractPromptsFromContent(content);
      return {
        generatedContent: content,
        prompts,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    }
  }

  private extractPromptsFromContent(content: string): string[] {
    // Try to find prompts array in potentially malformed JSON
    const promptsMatch = content.match(/"prompts"\s*:\s*\[([\s\S]*?)\]/);
    if (promptsMatch && promptsMatch[1]) {
      const items = promptsMatch[1].match(/"([^"]+)"/g);
      if (items && items.length > 0) {
        return items.map((item) => item.replace(/^"|"$/g, ''));
      }
    }
    // Fallback: return empty — caller must handle
    return [];
  }
}

// Singleton instance
export const interpolatePromptsUseCase = new InterpolatePromptsUseCase();
