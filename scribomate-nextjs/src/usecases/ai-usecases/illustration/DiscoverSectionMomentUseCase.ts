/**
 * DiscoverSectionMomentUseCase
 *
 * Finds ONE new visual moment in a story section that is not yet covered by
 * existing moments. The LLM analyzes narrative gaps and returns a single
 * moment with full metadata (anchorContext for positioning).
 *
 * Pattern: Extends IllustrationBaseUseCase (uses English prompts for TTI compatibility).
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getDiscoverSectionMomentSystemMessage,
  buildDiscoverSectionMomentUserMessage,
} from '@/lib/ai/prompts/illustration';
import type {
  DiscoverSectionMomentInput,
} from '@/shared/types/tti.usecase.types';
import type {
  MomentAnchorContext,
  AnchorPoint,
} from '@/shared/types/tti.moment.types';
import type {
  SceneElement,
  SceneLocation,
  LegacyMomentRef,
} from '@/shared/types/tti.scene.types';
import { parseSceneElements, parseSceneLocation, parseRawRefMoments } from './shared/momentMetadataParsers';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// ANCHOR CONTEXT VALIDATION CONSTANTS
// ============================================

const MIN_KEYWORD_LENGTH = 3;
const MAX_KEYWORDS = 5;
const MIN_KEYWORDS = 3;
const MIN_SENTENCE_LENGTH = 10;

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface DiscoverSectionMomentRequest extends IllustrationBaseRequest {
  prompt: DiscoverSectionMomentInput;
  model?: string;
}

export interface DiscoverSectionMomentUseCaseResult extends BaseAIResult {
  moment: {
    title: string;
    description: string;
    visualElements: string[];
    mood: string;
    characterIds: string[];
    anchorContext?: MomentAnchorContext;
    sceneElements?: SceneElement[];
    sceneLocation?: SceneLocation;
    cameraPerspective?: string;
    rawRefMoments?: LegacyMomentRef[];
  } | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USE CASE
// ============================================

export class DiscoverSectionMomentUseCase extends IllustrationBaseUseCase<
  DiscoverSectionMomentRequest,
  DiscoverSectionMomentUseCaseResult
> {
  readonly useCase: UseCase = 'illustration-discover-section-moment';

  protected getEntityName(): string {
    return 'discover-section-moment';
  }

  protected override getSystemMessage(): string {
    return getDiscoverSectionMomentSystemMessage();
  }

  protected formatUserMessage(input: DiscoverSectionMomentInput): string {
    return buildDiscoverSectionMomentUserMessage(input);
  }

  /**
   * Parse LLM response into a single moment.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): DiscoverSectionMomentUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const rawData = JSON.parse(cleanContent);

      // The LLM should return { moment: { ... } }
      const rawMoment = rawData.moment;
      if (!rawMoment || typeof rawMoment !== 'object') {
        throw new Error('Invalid response: missing moment object');
      }

      if (!rawMoment.title || !rawMoment.description) {
        throw new Error('Moment missing required fields (title, description)');
      }

      const anchorContext = this.parseAnchorContext(rawMoment.anchorContext);

      const moment = {
        title: String(rawMoment.title),
        description: String(rawMoment.description),
        visualElements: Array.isArray(rawMoment.visualElements)
          ? rawMoment.visualElements.map(String)
          : [],
        mood: rawMoment.mood ? String(rawMoment.mood) : 'neutral',
        characterIds: Array.isArray(rawMoment.characterIds)
          ? rawMoment.characterIds.map(String)
          : [],
        ...(anchorContext && { anchorContext }),
        ...parseSceneElements(rawMoment.sceneElements),
        ...parseSceneLocation(rawMoment.sceneLocation),
        ...(rawMoment.cameraPerspective && { cameraPerspective: String(rawMoment.cameraPerspective) }),
        ...parseRawRefMoments(rawMoment.refMoments),
      };

      logger.info('[DiscoverSectionMoment] Successfully discovered moment', {
        context: 'createResult',
        metadata: { title: moment.title },
      });

      return {
        generatedContent: content,
        moment,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown';
      logger.error('[DiscoverSectionMoment] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        },
      });

      this._lastParseError = `Discover section moment failed to parse LLM response: ${errorMsg}`;

      return {
        generatedContent: content,
        moment: null,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    }
  }

  /**
   * Parse and validate anchorContext from LLM response.
   */
  private parseAnchorContext(rawContext: unknown): MomentAnchorContext | undefined {
    if (!rawContext || typeof rawContext !== 'object') {
      return undefined;
    }

    const ctx = rawContext as Record<string, unknown>;

    if (!ctx.start || typeof ctx.start !== 'object') {
      logger.warn('[DiscoverSectionMoment] anchorContext missing start object', {
        context: 'parseAnchorContext',
      });
      return undefined;
    }

    if (!ctx.end || typeof ctx.end !== 'object') {
      logger.warn('[DiscoverSectionMoment] anchorContext missing end object', {
        context: 'parseAnchorContext',
      });
      return undefined;
    }

    const startAnchor = this.parseAnchorPoint(ctx.start, 'start');
    const endAnchor = this.parseAnchorPoint(ctx.end, 'end');

    if (!startAnchor || !endAnchor) {
      return undefined;
    }

    return { start: startAnchor, end: endAnchor };
  }

  /**
   * Parse and validate a single anchor point.
   */
  private parseAnchorPoint(
    rawPoint: unknown,
    pointType: 'start' | 'end'
  ): AnchorPoint | undefined {
    if (!rawPoint || typeof rawPoint !== 'object') {
      return undefined;
    }

    const point = rawPoint as Record<string, unknown>;

    if (!Array.isArray(point.keywords)) {
      logger.warn(`[DiscoverSectionMoment] anchorContext.${pointType} missing keywords array`, {
        context: 'parseAnchorPoint',
        metadata: { pointType },
      });
      return undefined;
    }

    const keywords = point.keywords
      .map((k) => (typeof k === 'string' ? k.trim() : ''))
      .filter((k) => k.length >= MIN_KEYWORD_LENGTH)
      .slice(0, MAX_KEYWORDS);

    if (keywords.length < MIN_KEYWORDS) {
      logger.warn(`[DiscoverSectionMoment] anchorContext.${pointType} has too few valid keywords`, {
        context: 'parseAnchorPoint',
        metadata: { pointType, keywordCount: keywords.length, required: MIN_KEYWORDS },
      });
      return undefined;
    }

    const approximateSentence =
      typeof point.approximateSentence === 'string'
        ? point.approximateSentence.trim()
        : '';

    if (approximateSentence.length < MIN_SENTENCE_LENGTH) {
      logger.warn(`[DiscoverSectionMoment] anchorContext.${pointType} has invalid approximateSentence`, {
        context: 'parseAnchorPoint',
        metadata: { pointType, sentenceLength: approximateSentence.length },
      });
      return undefined;
    }

    return { keywords, approximateSentence };
  }
}

// Singleton instance
export const discoverSectionMomentUseCase = new DiscoverSectionMomentUseCase();
