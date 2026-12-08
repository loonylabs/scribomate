/**
 * ExtractSectionMomentsUseCase
 *
 * Extracts visually distinct "moments" from a story section for multi-image generation.
 * Each moment represents a scene that can be independently illustrated.
 *
 * Pattern: Extends IllustrationBaseUseCase (uses English prompts for TTI compatibility).
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getExtractSectionMomentsSystemMessage,
  buildExtractSectionMomentsUserMessage,
  MOMENT_DENSITY_RANGES,
} from '@/lib/ai/prompts/illustration';
import type {
  ExtractSectionMomentsInput,
  ExtractSectionMomentsResult,
} from '@/shared/types/tti.usecase.types';
import type {
  MomentAnchorContext,
  AnchorPoint,
} from '@/shared/types/tti.moment.types';
import { parseSceneElements, parseSceneLocation, parseRawRefMoments } from './shared/momentMetadataParsers';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// ANCHOR CONTEXT VALIDATION CONSTANTS
// ============================================

/** Minimum keyword length to include */
const MIN_KEYWORD_LENGTH = 3;
/** Maximum number of keywords to keep */
const MAX_KEYWORDS = 5;
/** Minimum number of keywords required for valid anchorContext */
const MIN_KEYWORDS = 3;
/** Minimum length for approximateSentence */
const MIN_SENTENCE_LENGTH = 10;

// ============================================
// REQUEST / RESULT TYPES
// ============================================

/**
 * Request interface for the UseCase.
 */
export interface ExtractSectionMomentsRequest extends IllustrationBaseRequest {
  prompt: ExtractSectionMomentsInput;
  model?: string;
}

/**
 * Result interface from the UseCase.
 */
export interface ExtractSectionMomentsUseCaseResult extends BaseAIResult {
  moments: ExtractSectionMomentsResult['moments'];
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

/**
 * UseCase for extracting visual moments from story sections.
 *
 * The extracted moments are used for multi-image generation,
 * allowing users to create multiple illustrations per section.
 */
export class ExtractSectionMomentsUseCase extends IllustrationBaseUseCase<
  ExtractSectionMomentsRequest,
  ExtractSectionMomentsUseCaseResult
> {
  readonly useCase: UseCase = 'illustration-extract-section-moments';

  /**
   * Entity name for logging/debugging.
   */
  protected getEntityName(): string {
    return 'section-moments';
  }

  /**
   * System message for moment extraction.
   * Extracts momentDensity from the request to adapt the prompt.
   */
  protected override getSystemMessage(request?: ExtractSectionMomentsRequest): string {
    const density = request?.prompt?.momentDensity ?? 'maximum';
    return getExtractSectionMomentsSystemMessage(density);
  }

  /**
   * Format the user message with section content.
   */
  protected formatUserMessage(input: ExtractSectionMomentsInput): string {
    return buildExtractSectionMomentsUserMessage(input);
  }

  /**
   * Parse LLM response into moments array.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ExtractSectionMomentsUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const rawData = JSON.parse(cleanContent);

      // Validate moments array
      if (!rawData.moments || !Array.isArray(rawData.moments)) {
        throw new Error('Invalid response: missing moments array');
      }

      // Parse locations into a map for quick lookup
      const locationsMap = new Map<string, Record<string, unknown>>();
      if (Array.isArray(rawData.locations)) {
        for (const loc of rawData.locations) {
          if (loc && typeof loc === 'object' && typeof loc.id === 'string') {
            locationsMap.set(loc.id, loc as Record<string, unknown>);
          }
        }
      }

      // Validate and normalize each moment
      const moments = rawData.moments.map((m: Record<string, unknown>, index: number) => {
        if (!m.title || !m.description) {
          throw new Error(`Moment ${index} missing required fields`);
        }

        // Parse and validate anchorContext if present
        const anchorContext = this.parseAnchorContext(m.anchorContext, index);

        // Map locationId to a sceneLocation object if it exists in the master locations array
        let sceneLocationObj = m.sceneLocation;
        if (typeof m.locationId === 'string' && locationsMap.has(m.locationId)) {
          sceneLocationObj = locationsMap.get(m.locationId);
        }

        return {
          title: String(m.title),
          description: String(m.description),
          visualElements: Array.isArray(m.visualElements)
            ? m.visualElements.map(String)
            : [],
          mood: m.mood ? String(m.mood) : 'neutral',
          characterIds: Array.isArray(m.characterIds)
            ? m.characterIds.map(String)
            : [],
          ...(anchorContext && { anchorContext }),
          ...(typeof m.cameraPerspective === 'string' && { cameraPerspective: m.cameraPerspective }),
          ...parseSceneElements(m.sceneElements),
          ...parseSceneLocation(sceneLocationObj),
          ...parseRawRefMoments(m.refMoments),
          ...(typeof m.locationId === 'string' ? { locationId: m.locationId } : {}),
        };
      });

      // Warn if moment count is outside the broadest possible range (1-10)
      // The actual target range depends on density but LLMs may under/overshoot
      if (moments.length < 1 || moments.length > 10) {
        logger.warn('[ExtractSectionMoments] Unexpected moment count', {
          context: 'createResult',
          metadata: { count: moments.length },
        });
      }

      logger.info('[ExtractSectionMoments] Successfully extracted moments', {
        context: 'createResult',
        metadata: {
          momentCount: moments.length,
          titles: moments.map((m: { title: string }) => m.title),
        },
      });

      return {
        generatedContent: content,
        moments,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0, // Set by framework
        outputTokens: 0,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown';
      logger.error('[ExtractSectionMoments] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        },
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Section moments extraction failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        moments: [],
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
   * Returns undefined if the anchorContext is invalid or missing.
   * Expects nested structure: { start: AnchorPoint, end: AnchorPoint }
   *
   * @param rawContext - The raw anchorContext object from LLM
   * @param momentIndex - Index for logging purposes
   * @returns Validated MomentAnchorContext or undefined
   */
  private parseAnchorContext(
    rawContext: unknown,
    momentIndex: number
  ): MomentAnchorContext | undefined {
    // Skip if not an object
    if (!rawContext || typeof rawContext !== 'object') {
      return undefined;
    }

    const ctx = rawContext as Record<string, unknown>;

    // Validate start and end objects exist
    if (!ctx.start || typeof ctx.start !== 'object') {
      logger.warn('[ExtractSectionMoments] anchorContext missing start object', {
        context: 'parseAnchorContext',
        metadata: { momentIndex },
      });
      return undefined;
    }

    if (!ctx.end || typeof ctx.end !== 'object') {
      logger.warn('[ExtractSectionMoments] anchorContext missing end object', {
        context: 'parseAnchorContext',
        metadata: { momentIndex },
      });
      return undefined;
    }

    // Parse start and end anchor points
    const startAnchor = this.parseAnchorPoint(ctx.start, momentIndex, 'start');
    const endAnchor = this.parseAnchorPoint(ctx.end, momentIndex, 'end');

    // Both start and end must be valid
    if (!startAnchor || !endAnchor) {
      return undefined;
    }

    return {
      start: startAnchor,
      end: endAnchor,
    };
  }

  /**
   * Parse and validate a single anchor point (start or end).
   *
   * @param rawPoint - The raw anchor point object from LLM
   * @param momentIndex - Index for logging purposes
   * @param pointType - 'start' or 'end' for logging
   * @returns Validated AnchorPoint or undefined
   */
  private parseAnchorPoint(
    rawPoint: unknown,
    momentIndex: number,
    pointType: 'start' | 'end'
  ): AnchorPoint | undefined {
    if (!rawPoint || typeof rawPoint !== 'object') {
      return undefined;
    }

    const point = rawPoint as Record<string, unknown>;

    // Validate keywords array
    if (!Array.isArray(point.keywords)) {
      logger.warn(`[ExtractSectionMoments] anchorContext.${pointType} missing keywords array`, {
        context: 'parseAnchorPoint',
        metadata: { momentIndex, pointType },
      });
      return undefined;
    }

    // Filter and normalize keywords
    const keywords = point.keywords
      .map((k) => (typeof k === 'string' ? k.trim() : ''))
      .filter((k) => k.length >= MIN_KEYWORD_LENGTH)
      .slice(0, MAX_KEYWORDS);

    // Require minimum number of valid keywords
    if (keywords.length < MIN_KEYWORDS) {
      logger.warn(`[ExtractSectionMoments] anchorContext.${pointType} has too few valid keywords`, {
        context: 'parseAnchorPoint',
        metadata: { momentIndex, pointType, keywordCount: keywords.length, required: MIN_KEYWORDS },
      });
      return undefined;
    }

    // Validate approximateSentence
    const approximateSentence =
      typeof point.approximateSentence === 'string'
        ? point.approximateSentence.trim()
        : '';

    if (approximateSentence.length < MIN_SENTENCE_LENGTH) {
      logger.warn(`[ExtractSectionMoments] anchorContext.${pointType} has invalid approximateSentence`, {
        context: 'parseAnchorPoint',
        metadata: { momentIndex, pointType, sentenceLength: approximateSentence.length },
      });
      return undefined;
    }

    return {
      keywords,
      approximateSentence,
    };
  }
}

// Singleton instance for convenience
export const extractSectionMomentsUseCase = new ExtractSectionMomentsUseCase();
