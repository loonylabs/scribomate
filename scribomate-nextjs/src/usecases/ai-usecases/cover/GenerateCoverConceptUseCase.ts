/**
 * GenerateCoverConceptUseCase
 *
 * Analyzes a book's details (title, genre, protagonist, setting, tone, style tags)
 * and generates an optimized TTI prompt for cover image generation.
 *
 * Output: Structured cover concept with TTI prompt, color palette, mood, composition,
 * and title placement suggestion.
 *
 * Pattern: Extends IllustrationBaseUseCase (English prompts for TTI)
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from '../illustration/illustration-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getCoverConceptSystemMessage,
  buildCoverConceptUserMessage,
  type CoverConceptInput,
} from '@/lib/ai/prompts/illustration/cover-concept.prompts';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface GenerateCoverConceptRequest extends IllustrationBaseRequest {
  prompt: CoverConceptInput;
  model?: string;
}

export interface CoverConceptResult extends BaseAIResult {
  coverPrompt: string;
  colorPalette: string[];
  mood: string;
  composition: string;
  titlePlacement: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

export class GenerateCoverConceptUseCase extends IllustrationBaseUseCase<
  GenerateCoverConceptRequest,
  CoverConceptResult
> {
  readonly useCase: UseCase = 'generate-cover-concept';

  protected override getUseCaseRetries(): number { return 2; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  protected getEntityName(): string {
    return 'cover-concept';
  }

  protected override getSystemMessage(): string {
    return getCoverConceptSystemMessage();
  }

  protected override getFallbackSystemMessage(): string {
    return 'You are a professional book cover designer. Analyze the book and create an optimized cover image prompt.';
  }

  protected formatUserMessage(input: CoverConceptInput): string {
    return buildCoverConceptUserMessage(input);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CoverConceptResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent) as {
        coverPrompt: string;
        colorPalette: string[];
        mood: string;
        composition: string;
        titlePlacement: string;
      };

      if (!parsed.coverPrompt) {
        throw new Error('Invalid response: missing coverPrompt field');
      }

      // Truncate prompt if too long
      let finalPrompt = parsed.coverPrompt;
      if (finalPrompt.length > 2000) {
        finalPrompt = finalPrompt.substring(0, 2000);
        logger.warn('[CoverConcept] Prompt trimmed to 2000 chars', {
          context: 'createResult',
          metadata: { originalLength: parsed.coverPrompt.length },
        });
      }

      logger.info('[CoverConcept] Generated cover concept', {
        context: 'createResult',
        metadata: {
          promptLength: finalPrompt.length,
          paletteColors: parsed.colorPalette?.length ?? 0,
        },
      });

      return {
        generatedContent: content,
        coverPrompt: finalPrompt,
        colorPalette: Array.isArray(parsed.colorPalette) ? parsed.colorPalette.slice(0, 5) : [],
        mood: parsed.mood || 'warm and inviting',
        composition: parsed.composition || 'centered subject',
        titlePlacement: parsed.titlePlacement || 'top center',
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      logger.error('[CoverConcept] Failed to parse response', {
        context: 'createResult',
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown',
          contentPreview: content.substring(0, 300),
        },
      });

      // Fallback: try to extract prompt from raw content
      return {
        generatedContent: content,
        coverPrompt: this.extractPromptFromContent(content),
        colorPalette: [],
        mood: 'warm and inviting',
        composition: 'centered subject',
        titlePlacement: 'top center',
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    }
  }

  private extractPromptFromContent(content: string): string {
    // Try to find coverPrompt in JSON
    const promptMatch = content.match(/"coverPrompt"\s*:\s*"([^"]+)"/);
    if (promptMatch && promptMatch[1]) {
      return promptMatch[1].substring(0, 2000);
    }

    // Fallback: use cleaned content
    const cleanContent = content
      .replace(/[{}"[\]]/g, '')
      .replace(/\n+/g, ' ')
      .trim();

    return cleanContent.substring(0, 500) || 'A beautiful children\'s book cover illustration';
  }
}

export const generateCoverConceptUseCase = new GenerateCoverConceptUseCase();
