/**
 * ReassignMomentLocationUseCase
 *
 * Analyzes whether a moment needs a different location (camera position)
 * and suggests an existing or new location. Forces chain-of-thought via
 * a mandatory "reasoning" field in the response.
 *
 * Pattern: Extends IllustrationBaseUseCase (uses English prompts for TTI compatibility).
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import {
  getReassignMomentLocationSystemMessage,
  buildReassignMomentLocationUserMessage,
} from '@/lib/ai/prompts/illustration';
import type {
  ReassignMomentLocationInput,
  ReassignMomentLocationResult,
} from '@/shared/types/tti.usecase.types';
import type { SceneLocation } from '@/shared/types/tti.scene.types';
import { parseSceneLocation } from './shared/momentMetadataParsers';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface ReassignMomentLocationRequest extends IllustrationBaseRequest {
  prompt: ReassignMomentLocationInput;
  model?: string;
}

export interface ReassignMomentLocationUseCaseResult extends BaseAIResult {
  reassignment: ReassignMomentLocationResult | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USE CASE
// ============================================

export class ReassignMomentLocationUseCase extends IllustrationBaseUseCase<
  ReassignMomentLocationRequest,
  ReassignMomentLocationUseCaseResult
> {
  readonly useCase: UseCase = 'illustration-reassign-moment-location';

  protected getEntityName(): string {
    return 'reassign-moment-location';
  }

  protected override getSystemMessage(): string {
    return getReassignMomentLocationSystemMessage();
  }

  protected formatUserMessage(input: ReassignMomentLocationInput): string {
    return buildReassignMomentLocationUserMessage(input);
  }

  /**
   * Parse LLM response into a reassignment recommendation.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ReassignMomentLocationUseCaseResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const rawData = JSON.parse(cleanContent);

      // Validate required fields
      if (!rawData.reasoning || typeof rawData.reasoning !== 'string') {
        throw new Error('Invalid response: missing reasoning field');
      }

      const recommendation = rawData.recommendation;
      if (!['keep', 'existing', 'new'].includes(recommendation)) {
        throw new Error(`Invalid recommendation: ${recommendation}`);
      }

      const reassignment: ReassignMomentLocationResult = {
        reasoning: rawData.reasoning,
        recommendation,
        cameraPerspective: rawData.cameraPerspective || undefined,
      };

      // Parse location data based on recommendation
      if (recommendation === 'existing') {
        if (!rawData.locationId || typeof rawData.locationId !== 'string') {
          throw new Error('Recommendation "existing" requires locationId');
        }
        reassignment.locationId = rawData.locationId;
      } else if (recommendation === 'new') {
        if (!rawData.newLocation || typeof rawData.newLocation !== 'object') {
          throw new Error('Recommendation "new" requires newLocation object');
        }
        const parsed = parseSceneLocation(rawData.newLocation);
        if (!parsed.sceneLocation) {
          throw new Error('Failed to parse newLocation object');
        }
        reassignment.newLocation = parsed.sceneLocation;
      }

      logger.info('[ReassignMomentLocation] Successfully analyzed moment location', {
        context: 'createResult',
        metadata: {
          recommendation,
          locationId: reassignment.locationId,
          newLocationId: reassignment.newLocation?.id,
        },
      });

      return {
        generatedContent: content,
        reassignment,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown';
      logger.error('[ReassignMomentLocation] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        },
      });

      this._lastParseError = `Reassign moment location failed to parse LLM response: ${errorMsg}`;

      return {
        generatedContent: content,
        reassignment: null,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0,
        outputTokens: 0,
      };
    }
  }
}

// Singleton instance
export const reassignMomentLocationUseCase = new ReassignMomentLocationUseCase();
