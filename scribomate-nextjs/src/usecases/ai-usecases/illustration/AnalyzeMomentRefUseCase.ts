/**
 * AnalyzeMomentRefUseCase
 *
 * Sends a reference moment image + target scene description to a Vision-LLM
 * to identify ALL visual elements in the reference image with categories,
 * and mark which are shared with the target scene.
 *
 * Uses formatMultimodalContent() (same pattern as DescribeImageUseCase) to
 * bypass the text-only path and send image + text instruction directly.
 *
 * Returns:
 * - allElements: ALL elements with category + isShared flag (for advanced mode UI)
 *
 * Pattern: Extends IllustrationBaseUseCase (which extends EntityCreatorBaseUseCase)
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { type UseCase } from '@/shared/config/usecase.config';
import { logger } from '@/lib/logging';
import type { MultimodalContent } from '@loonylabs/llm-middleware';
import type {
  AnalyzeMomentRefInput,
} from '@/shared/types/tti.usecase.types';
import type {
  MomentRefVisualElement,
  MomentRefElementCategory,
} from '@/shared/types/tti.scene.types';
import {
  getAnalyzeMomentRefSystemMessage,
  buildAnalyzeMomentRefTextInstruction,
} from '@/lib/ai/prompts/illustration';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface AnalyzeMomentRefRequest extends IllustrationBaseRequest {
  prompt: AnalyzeMomentRefInput;
}

export interface AnalyzeMomentRefUseCaseResult extends BaseAIResult {
  allElements: MomentRefVisualElement[];
}

// ============================================
// CONSTANTS
// ============================================

const VALID_CATEGORIES: MomentRefElementCategory[] = [
  'character', 'object', 'environment', 'lighting', 'texture',
];

// ============================================
// USECASE CLASS
// ============================================

export class AnalyzeMomentRefUseCase extends IllustrationBaseUseCase<
  AnalyzeMomentRefRequest,
  AnalyzeMomentRefUseCaseResult
> {
  readonly useCase: UseCase = 'illustration-analyze-moment-ref';

  protected getEntityName(): string {
    return 'analyze-moment-ref';
  }

  protected override getSystemMessage(): string {
    return getAnalyzeMomentRefSystemMessage();
  }

  /**
   * Override formatMultimodalContent to send image + text via vision.
   * This bypasses the text-only path (formatUserMessage + getUserTemplate).
   */
  protected override formatMultimodalContent(
    prompt: AnalyzeMomentRefInput,
    _request: AnalyzeMomentRefRequest
  ): MultimodalContent {
    return [
      {
        type: 'image',
        data: prompt.imageBase64,
        mimeType: prompt.imageMimeType,
        detail: 'high',
      },
      {
        type: 'text',
        text: buildAnalyzeMomentRefTextInstruction({
          targetMomentDescription: prompt.targetMomentDescription,
          targetCharacters: prompt.targetCharacters,
          targetLocation: prompt.targetLocation,
        }),
      },
    ];
  }

  // formatUserMessage is required by the abstract contract but won't be called
  // when formatMultimodalContent returns non-null.
  protected formatUserMessage(_input: AnalyzeMomentRefInput): string {
    return 'Analyze the moment reference image.';
  }

  protected override getResponseProcessingOptions() {
    return {
      extractThinkTags: true,
      extractMarkdown: true,
      validateJson: true,
      cleanJson: true,
    };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): AnalyzeMomentRefUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent);

      // Validate allElements (new format)
      let allElements: MomentRefVisualElement[] = (parsed.allElements || [])
        .filter(
          (el: any): el is MomentRefVisualElement =>
            typeof el.name === 'string' &&
            typeof el.visualDescription === 'string' &&
            typeof el.category === 'string'
        )
        .map((el: MomentRefVisualElement) => ({
          name: el.name,
          visualDescription: el.visualDescription,
          category: VALID_CATEGORIES.includes(el.category) ? el.category : 'object',
          isShared: typeof el.isShared === 'boolean' ? el.isShared : false,
          ...(typeof el.matchReasoning === 'string' ? { matchReasoning: el.matchReasoning } : {}),
          ...(typeof el.isStageLayerElement === 'boolean' ? { isStageLayerElement: el.isStageLayerElement } : {}),
        }));

      // Fall back to legacy sharedElements if allElements is empty (older model responses)
      if (allElements.length === 0 && Array.isArray(parsed.sharedElements)) {
        allElements = parsed.sharedElements
          .filter(
            (el: any) => typeof el.name === 'string' && typeof el.visualDescription === 'string'
          )
          .map((el: any) => ({
            name: el.name,
            visualDescription: el.visualDescription,
            category: 'object' as MomentRefElementCategory,
            isShared: true,
          }));
      }

      if (allElements.length === 0) {
        throw new Error('Invalid response: no elements found');
      }

      const sharedCount = allElements.filter(el => el.isShared).length;

      logger.info('[AnalyzeMomentRef] Analysis complete', {
        context: 'createResult',
        metadata: {
          allElementCount: allElements.length,
          sharedElementCount: sharedCount,
        },
      });

      return {
        generatedContent: content,
        allElements,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown';
      logger.error('[AnalyzeMomentRef] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        },
      });

      this._lastParseError = `Moment ref analysis failed to parse LLM response: ${errorMsg}`;

      return {
        generatedContent: content,
        allElements: [],
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
      };
    }
  }
}

// Singleton instance
export const analyzeMomentRefUseCase = new AnalyzeMomentRefUseCase();
