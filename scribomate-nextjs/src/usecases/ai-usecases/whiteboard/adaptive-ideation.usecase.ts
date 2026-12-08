/**
 * Adaptive Ideation Use Case (Phase 1)
 *
 * Orchestrates creative conversation with readiness scoring.
 * Uses a single "Structuring Partner" persona for all conversations.
 *
 * Ported from Express backend with import paths adjusted for Next.js.
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import {
  AdaptiveIdeationResponse,
  AdaptiveIdeationMode,
  buildSystemMessage,
  buildEpisodeSystemMessage,
  buildUserMessage,
} from '@/lib/ai/prompts/whiteboard/adaptive-ideation.messages';
import type { WhiteboardSeriesContextData } from '@/lib/hooks/useWhiteboardSeriesContext';
import { logger } from '@/lib/logging';
import { WhiteboardContext, ConversationMessage } from '@/shared/types/whiteboard.types';
import type { Locale } from '@/lib/ai/schemas/types';
import { BookType } from '@/shared/config/book-types.config';

export interface AdaptiveIdeationRequest extends BaseAIRequest<string> {
  userMessage: string;
  context: WhiteboardContext;
  conversationHistory: ConversationMessage[];
  model: string;
  /** When true, the 3rd smart option will be a topic-switch suggestion */
  showTopicSwitch?: boolean;
  /** Locale for multilingual support (de/en) */
  bookLanguage?: Locale;
  /** Book type for tailored guidance (children's book vs novel etc.) */
  bookType?: BookType;
  /** Target age group for children's book age-specific guidance */
  targetAgeGroup?: string;
  /**
   * Invocation mode. `'full'` (default) builds the full prompt and asks for
   * 3 smartOptions (user-facing chat). `'light'` skips the entire smartOptions
   * slot-rules block + persona sub-block + Slot 3 user-message indicator and
   * uses a JSON contract without smartOptions — for AI-to-AI pipeline calls
   * (whiteboardStoryPhase) where the chips are never rendered. Saves
   * ~1 000 input + ~50 output tokens per turn.
   */
  mode?: AdaptiveIdeationMode;
}

export interface AdaptiveIdeationResult extends BaseAIResult {
  response: AdaptiveIdeationResponse;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Phase 1: Adaptive Ideation Use Case
 *
 * Extends ScribomateBaseAIUseCase with readiness scoring
 * for the whiteboard conversation.
 */
export class AdaptiveIdeationUseCase extends ScribomateBaseAIUseCase<
  string,
  AdaptiveIdeationRequest,
  AdaptiveIdeationResult
> {
  readonly useCase: UseCase = 'whiteboard-chat';

  private _staticSystemMessage: string = '';
  private _ideationRequest?: AdaptiveIdeationRequest;
  private _currentLocale: Locale = 'de';
  private _currentMode: AdaptiveIdeationMode = 'full';

  protected get systemMessage(): string {
    return this._staticSystemMessage;
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (userMessage: string) => {
      if (!this._ideationRequest) return userMessage;

      // Map locale to language name for buildUserMessage
      const languageName = this._ideationRequest.bookLanguage === 'en' ? 'English' : 'Deutsch';

      return buildUserMessage({
        currentMessage: userMessage,
        conversationHistory: this._ideationRequest.conversationHistory || [],
        context: this._ideationRequest.context,
        language: languageName,  // Pass language for localized user message
        showTopicSwitch: this._ideationRequest.showTopicSwitch,  // Slot 3 mode via user message (not system message) for cache stability
        mode: this._currentMode,
      });
    };
  }

  public async execute(request: AdaptiveIdeationRequest): Promise<AdaptiveIdeationResult> {
    this._ideationRequest = request;
    // Store locale for use in fallback messages
    this._currentLocale = request.bookLanguage || 'de';
    // Mode controls smartOptions generation (see AdaptiveIdeationMode JSDoc)
    this._currentMode = request.mode ?? 'full';

    // Map locale to language name for buildSystemMessage
    const languageName = this._currentLocale === 'en' ? 'English' : 'Deutsch';

    // Check for series context — use episode-specific prompt if available
    const seriesContext = request.context?.seriesContext as WhiteboardSeriesContextData | undefined;

    if (seriesContext?.seriesTitle) {
      // Episode mode: completely replace system message with episode-specific one
      // NOTE: showTopicSwitch removed from system message — now passed via user message for cache stability
      this._staticSystemMessage = buildEpisodeSystemMessage(
        seriesContext,
        languageName,
        request.bookType,
        request.targetAgeGroup,
        this._currentMode
      );
    } else {
      // Standard mode: use generic 'vague_idea' persona (Structuring Partner)
      // NOTE: showTopicSwitch removed from system message — now passed via user message for cache stability
      this._staticSystemMessage = buildSystemMessage(
        'vague_idea',
        languageName,
        request.bookType,
        request.targetAgeGroup,
        this._currentMode
      );
    }

    logger.info('[AdaptiveIdeation] Processing request', {
      context: 'AdaptiveIdeationUseCase',
      metadata: {
        locale: request.bookLanguage || 'de',
        bookType: request.bookType || 'none',
        messageCount: request.conversationHistory?.length || 0,
        contextKeys: Object.keys(request.context || {}),
        systemMessageLength: this._staticSystemMessage.length,
        isSeriesBound: !!seriesContext?.seriesTitle,
        mode: this._currentMode,
      }
    });

    const baseRequest = {
      ...request,
      prompt: request.userMessage,
      model: request.model
    };

    return super.execute(baseRequest);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): AdaptiveIdeationResult {
    let response: AdaptiveIdeationResponse;

    logger.debug('[AdaptiveIdeation] Raw AI response', {
      context: 'AdaptiveIdeationUseCase',
      metadata: {
        rawContent: content,
        hasThinking: !!thinking,
      }
    });

    try {
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleanContent);

      // Localized default message if AI didn't provide one
      const defaultMessage = this._currentLocale === 'en'
        ? 'I\'m all ears...'
        : 'Ich bin ganz Ohr...';

      // Light mode: model is instructed to omit smartOptions; bypass validation
      // to avoid filling in defaults that would be discarded by the pipeline anyway.
      const smartOptions = this._currentMode === 'light'
        ? []
        : this._validateAndNormalizeSmartOptions(parsed.smartOptions);

      response = {
        assistantMessage: parsed.assistantMessage || defaultMessage,
        smartOptions,
        readinessScore: this._parseReadinessScore(parsed.readinessScore),
      };

      logger.debug('[AdaptiveIdeation] Parsed response', {
        context: 'AdaptiveIdeationUseCase',
        metadata: {
          readinessScore: response.readinessScore,
          optionCount: response.smartOptions.length,
          mode: this._currentMode,
        }
      });

    } catch (error) {
      logger.error('[AdaptiveIdeation] Failed to parse response', {
        context: 'AdaptiveIdeationUseCase',
        metadata: {
          content,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      });

      // Localized fallback message
      const fallbackMessage = this._currentLocale === 'en'
        ? 'I\'m processing your ideas, but got a bit confused. Could you rephrase that?'
        : 'Ich verarbeite deine Ideen, bin aber kurz verwirrt worden. Könntest du das umformulieren?';

      response = {
        assistantMessage: fallbackMessage,
        // Light mode: empty array (no chips to render in pipeline path)
        smartOptions: this._currentMode === 'light' ? [] : this._getDefaultSmartOptions(),
        readinessScore: 0.0,
      };
    }

    return {
      response,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }

  private _parseReadinessScore(value: any): number {
    if (typeof value !== 'number') return 0.0;
    return Math.max(0.0, Math.min(1.0, value));
  }

  private _getDefaultSmartOptions(): string[] {
    if (this._currentLocale === 'en') {
      return [
        'Tell me more about your basic idea',
        'What characters do you have in mind',
        'Where does your story take place'
      ];
    }
    return [
      'Erzähl mir mehr über deine Grundidee',
      'Welche Figuren schweben dir vor',
      'Wo spielt deine Geschichte'
    ];
  }

  private _validateAndNormalizeSmartOptions(rawOptions: unknown): string[] {
    const defaultOptions = this._getDefaultSmartOptions();

    if (!Array.isArray(rawOptions) || rawOptions.length === 0) {
      logger.warn('[AdaptiveIdeation] No smartOptions provided, using defaults', {
        context: 'AdaptiveIdeationUseCase',
        metadata: { received: rawOptions }
      });
      return defaultOptions;
    }

    const validOptions = rawOptions
      .filter((opt): opt is string => typeof opt === 'string' && opt.trim().length > 0)
      .map(opt => {
        const trimmed = opt.trim();
        const wordCount = this._countWords(trimmed);

        if (wordCount < 5 || wordCount > 15) {
          logger.debug('[AdaptiveIdeation] Smart option word count outside 5-15 range', {
            context: 'AdaptiveIdeationUseCase',
            metadata: { option: trimmed, wordCount }
          });
        }

        return trimmed;
      });

    if (validOptions.length < 3) {
      logger.warn('[AdaptiveIdeation] Fewer than 3 smartOptions, filling with defaults', {
        context: 'AdaptiveIdeationUseCase',
        metadata: { received: validOptions.length }
      });

      const result = [...validOptions];
      let defaultIndex = 0;
      while (result.length < 3 && defaultIndex < defaultOptions.length) {
        if (!result.includes(defaultOptions[defaultIndex])) {
          result.push(defaultOptions[defaultIndex]);
        }
        defaultIndex++;
      }
      return result.slice(0, 3);
    }

    if (validOptions.length > 3) {
      logger.debug('[AdaptiveIdeation] More than 3 smartOptions, trimming to 3', {
        context: 'AdaptiveIdeationUseCase',
        metadata: { received: validOptions.length }
      });
      return validOptions.slice(0, 3);
    }

    return validOptions;
  }

  private _countWords(text: string): number {
    return text.split(/\s+/).filter(word => word.length > 0).length;
  }
}

export const adaptiveIdeationUseCase = new AdaptiveIdeationUseCase();
