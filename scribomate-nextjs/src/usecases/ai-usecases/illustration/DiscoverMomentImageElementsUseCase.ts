import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { type UseCase } from '@/shared/config/usecase.config';
import type { MultimodalContent } from '@loonylabs/llm-middleware';
import type { SceneElement, SceneLocation } from '@/shared/types/tti.scene.types';
import {
  getDiscoverMomentImageElementsSystemMessage,
  buildDiscoverMomentImageElementsTextInstruction,
  type DiscoverMomentImageElementsPromptInput,
} from '@/lib/ai/prompts/illustration';

export interface DiscoverMomentImageElementsRequest extends IllustrationBaseRequest {
  prompt: DiscoverMomentImageElementsPromptInput;
}

export interface DiscoverMomentImageElementsUseCaseResult extends BaseAIResult {
  newElements: SceneElement[];
  /** Existing elements the LLM suggests updating (e.g. newly discovered position, refined description) */
  updatedElements: SceneElement[];
  /** Suggested location update (e.g. spatialComposition added or improved) */
  updatedLocation?: Pick<SceneLocation, 'spatialComposition'>;
  inputTokens?: number;
  outputTokens?: number;
}

export class DiscoverMomentImageElementsUseCase extends IllustrationBaseUseCase<
  DiscoverMomentImageElementsRequest,
  DiscoverMomentImageElementsUseCaseResult
> {
  readonly useCase: UseCase = 'illustration-analyze-moment-ref'; // Reusing the same quota config as analyze-moment-ref

  protected getEntityName(): string {
    return 'discover-moment-image-elements';
  }

  protected override getSystemMessage(request?: DiscoverMomentImageElementsRequest): string {
    return getDiscoverMomentImageElementsSystemMessage(request?.prompt?.bookLanguage);
  }

  protected override formatMultimodalContent(
    prompt: DiscoverMomentImageElementsPromptInput,
    _request: DiscoverMomentImageElementsRequest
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
        text: buildDiscoverMomentImageElementsTextInstruction({
          targetLocation: prompt.targetLocation,
          currentSceneElements: prompt.currentSceneElements,
        }),
      },
    ];
  }

  protected formatUserMessage(_input: DiscoverMomentImageElementsPromptInput): string {
    return 'Analyze the generated image for new elements.';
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
  ): DiscoverMomentImageElementsUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const parsed = JSON.parse(cleanContent);

      const parseElements = (raw: unknown[]): SceneElement[] =>
        (raw || [])
          .filter(
            (el: any): el is SceneElement =>
              typeof el.name === 'string' &&
              typeof el.visualDescription === 'string' &&
              typeof el.category === 'string'
          )
          .map((el: any): SceneElement => ({
            name: el.name,
            visualDescription: el.visualDescription,
            category: el.category,
            ...(typeof el.position === 'string' ? { position: el.position } : {}),
          }));

      const newElements = parseElements(parsed.newElements);
      const updatedElements = parseElements(parsed.updatedElements);

      const updatedLocation: Pick<SceneLocation, 'spatialComposition'> | undefined =
        parsed.updatedLocation &&
        typeof parsed.updatedLocation.spatialComposition === 'string'
          ? { spatialComposition: parsed.updatedLocation.spatialComposition }
          : undefined;

      return {
        generatedContent: content,
        model: this.modelConfig?.name || 'unknown',
        newElements,
        updatedElements,
        updatedLocation,
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      throw new Error(`Failed to parse discovered elements: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

export const discoverMomentImageElementsUseCase = new DiscoverMomentImageElementsUseCase();