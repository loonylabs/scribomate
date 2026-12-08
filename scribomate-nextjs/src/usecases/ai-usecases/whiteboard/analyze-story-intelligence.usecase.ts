/**
 * Analyze Story Intelligence Use Case
 *
 * Generates structured metadata for a whiteboard story idea:
 * genre, age group, overall quality rating (1-10), and 6 descriptive
 * dimension scores (1-5). Lightweight, model resolved from USE_CASE_MODEL_CONFIG.
 *
 * @module usecases/ai-usecases/whiteboard/analyze-story-intelligence.usecase
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { ConversationMessage, StoryIntelligenceData, StoryIntelligenceStage } from '@/shared/types/whiteboard.types';
import type { Locale } from '@/lib/ai/schemas/types';

import {
  getStoryIntelligenceSystemMessageDe,
  getStoryIntelligenceUserMessageDe,
  getFallbackStoryIntelligenceDe,
} from '@/lib/ai/prompts/de/whiteboard/analyze-story-intelligence.prompts';
import {
  getStoryIntelligenceSystemMessageEn,
  getStoryIntelligenceUserMessageEn,
  getFallbackStoryIntelligenceEn,
} from '@/lib/ai/prompts/en/whiteboard/analyze-story-intelligence.prompts';

export interface StoryIntelligenceInput {
  conversationHistory: ConversationMessage[];
  concept?: string;
  sectionSummaries?: string[];
  evaluatedAtStage: StoryIntelligenceStage;
}

export interface AnalyzeStoryIntelligenceRequest extends BaseAIRequest<string> {
  input: StoryIntelligenceInput;
  bookLanguage?: Locale;
  model: string;
}

export interface AnalyzeStoryIntelligenceResult extends BaseAIResult {
  intelligence: Omit<StoryIntelligenceData, 'generatedAt' | 'evaluatedAtStage'>;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
}

export class AnalyzeStoryIntelligenceUseCase extends ScribomateBaseAIUseCase<
  string,
  AnalyzeStoryIntelligenceRequest,
  AnalyzeStoryIntelligenceResult
> {
  readonly useCase: UseCase = 'whiteboard-story-intelligence';

  private _currentLocale: Locale = 'de';
  private _currentInput?: StoryIntelligenceInput;

  protected get systemMessage(): string {
    return this._currentLocale === 'en'
      ? getStoryIntelligenceSystemMessageEn()
      : getStoryIntelligenceSystemMessageDe();
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_: string) => {
      if (!this._currentInput) return 'Analyze the story.';

      const conversationSummary = this._formatConversationHistory(
        this._currentInput.conversationHistory
      );

      const userMsgInput = {
        conversationSummary,
        concept: this._currentInput.concept,
        sectionSummaries: this._currentInput.sectionSummaries,
        evaluatedAtStage: this._currentInput.evaluatedAtStage,
      };

      return this._currentLocale === 'en'
        ? getStoryIntelligenceUserMessageEn(userMsgInput)
        : getStoryIntelligenceUserMessageDe(userMsgInput);
    };
  }

  public async execute(request: AnalyzeStoryIntelligenceRequest): Promise<AnalyzeStoryIntelligenceResult> {
    this._currentInput = request.input;
    this._currentLocale = request.bookLanguage || 'de';

    logger.info('[StoryIntelligence] Starting analysis', {
      context: 'AnalyzeStoryIntelligenceUseCase',
      metadata: {
        locale: this._currentLocale,
        evaluatedAtStage: request.input.evaluatedAtStage,
        messageCount: request.input.conversationHistory?.length || 0,
        hasConcept: !!request.input.concept,
        sectionCount: request.input.sectionSummaries?.length || 0,
        model: request.model,
      },
    });

    const baseRequest = {
      ...request,
      prompt: 'analyze-story-intelligence',
    };

    return super.execute(baseRequest);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
  ): AnalyzeStoryIntelligenceResult {
    let parsed: Omit<StoryIntelligenceData, 'generatedAt' | 'evaluatedAtStage'>;

    logger.debug('[StoryIntelligence] Raw AI response', {
      context: 'AnalyzeStoryIntelligenceUseCase',
      metadata: { rawContent: content.substring(0, 300) },
    });

    try {
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      const raw = JSON.parse(cleanContent);

      if (!raw.genre || typeof raw.overallRating !== 'number') {
        throw new Error('Missing required fields: genre or overallRating');
      }

      const clamp = (v: unknown, min: number, max: number): number => {
        const n = Math.round(Number(v));
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : Math.round((min + max) / 2);
      };

      parsed = {
        genre: String(raw.genre),
        ageGroup: String(raw.ageGroup || 'Alle Altersgruppen'),
        overallRating: clamp(raw.overallRating, 1, 10),
        dimensions: {
          tension: clamp(raw.dimensions?.tension, 1, 5),
          depth: clamp(raw.dimensions?.depth, 1, 5),
          humor: clamp(raw.dimensions?.humor, 1, 5),
          fantasy: clamp(raw.dimensions?.fantasy, 1, 5),
          pace: clamp(raw.dimensions?.pace, 1, 5),
          moralExplicitness: clamp(raw.dimensions?.moralExplicitness, 1, 5),
        },
        critique: typeof raw.critique === 'string' ? raw.critique.trim() : '',
        improvementSuggestion: typeof raw.improvementSuggestion === 'string' ? raw.improvementSuggestion.trim() : '',
      };

      logger.info('[StoryIntelligence] Successfully parsed', {
        context: 'AnalyzeStoryIntelligenceUseCase',
        metadata: { genre: parsed.genre, overallRating: parsed.overallRating },
      });
    } catch (error) {
      logger.error('[StoryIntelligence] Failed to parse response', {
        context: 'AnalyzeStoryIntelligenceUseCase',
        metadata: {
          content: content.substring(0, 200),
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      });

      const fallback = this._currentLocale === 'en'
        ? getFallbackStoryIntelligenceEn()
        : getFallbackStoryIntelligenceDe();
      parsed = fallback;
    }

    return {
      intelligence: parsed,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }

  private _formatConversationHistory(history: ConversationMessage[]): string {
    if (!history || history.length === 0) {
      return 'Keine Gesprächshistorie vorhanden.';
    }
    // Use last 20 messages to keep tokens low
    const recent = history.slice(-20);
    return recent
      .map((msg) => {
        const role = msg.role === 'user' ? 'Nutzer' : 'Assistent';
        return `${role}: ${msg.content}`;
      })
      .join('\n\n');
  }
}

export const analyzeStoryIntelligenceUseCase = new AnalyzeStoryIntelligenceUseCase();
