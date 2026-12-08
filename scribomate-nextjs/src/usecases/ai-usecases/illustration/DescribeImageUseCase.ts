/**
 * DescribeImageUseCase
 *
 * Sends an image to a Vision-LLM and generates a text-to-image prompt
 * describing the visual content. Used by the "Describe" button in
 * CreateVariantModal to auto-fill the Start Prompt field.
 *
 * Uses formatMultimodalContent() to bypass the text-only path and send
 * image + text instruction directly to the provider.
 *
 * Pattern: Extends IllustrationBaseUseCase (which extends EntityCreatorBaseUseCase)
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { type UseCase } from '@/shared/config/usecase.config';
import type { MultimodalContent } from '@loonylabs/llm-middleware';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface DescribeImageInput {
  /** Base64-encoded image data (without data: URI prefix) */
  imageBase64: string;
  /** MIME type of the image */
  imageMimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
}

export interface DescribeImageRequest extends IllustrationBaseRequest {
  prompt: DescribeImageInput;
}

export interface DescribeImageResult extends BaseAIResult {
  description: string;
}

// ============================================
// USECASE CLASS
// ============================================

export class DescribeImageUseCase extends IllustrationBaseUseCase<
  DescribeImageRequest,
  DescribeImageResult
> {
  readonly useCase: UseCase = 'illustration-describe-image';

  protected getEntityName(): string {
    return 'describe-image';
  }

  protected override getSystemMessage(): string {
    return `You are an expert at describing illustrations for image generation prompts.
Given an image, describe it as a detailed, self-contained text-to-image prompt.
Focus on: composition, characters (appearance, pose, expression), setting, lighting, colors, art style, mood.
Write in English. Output ONLY the prompt text, no JSON, no markdown, no explanation.
Keep it under 500 words.`;
  }

  /**
   * Override formatMultimodalContent to send image + text via vision.
   * This bypasses the text-only path (formatUserMessage + getUserTemplate).
   */
  protected override formatMultimodalContent(
    prompt: DescribeImageInput,
    _request: DescribeImageRequest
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
        text: 'Describe this image as a detailed text-to-image generation prompt. Focus on visual elements: composition, characters, setting, lighting, colors, art style, and mood. Output ONLY the prompt text.',
      },
    ];
  }

  // formatUserMessage is required by the abstract contract but won't be called
  // when formatMultimodalContent returns non-null.
  protected formatUserMessage(_input: DescribeImageInput): string {
    return 'Describe the image.';
  }

  protected override getResponseProcessingOptions() {
    return {
      extractThinkTags: true,
      extractMarkdown: false,
      validateJson: false,
      cleanJson: false,
    };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): DescribeImageResult {
    return {
      generatedContent: content,
      description: content.trim(),
      model: this.modelConfig?.name || 'unknown',
      usedPrompt,
      thinking,
    };
  }
}

// Singleton instance
export const describeImageUseCase = new DescribeImageUseCase();
