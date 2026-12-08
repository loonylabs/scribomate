/**
 * Generate Story Preview Use Case
 *
 * Generates a complete story preview including:
 * - Story Card (characters, settings, relationships)
 * - Blurb (Klappentext)
 * - Suggested Title
 * - Readiness Feedback
 *
 * Used on the Extract Prompts screen before transitioning to Book Creator.
 *
 * @module usecases/ai-usecases/whiteboard/generate-story-preview.usecase
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import { ConversationMessage } from '@/shared/types/whiteboard.types';
import type { Locale } from '@/lib/ai/schemas/types';
import { BookType } from '@/shared/config/book-types.config';

// Import localized prompts
import {
  getStoryPreviewSystemMessageDe,
  getStoryPreviewUserMessageDe,
  getFallbackStoryPreviewDe,
} from '@/lib/ai/prompts/de/whiteboard/generate-story-preview.prompts';
import {
  getStoryPreviewSystemMessageEn,
  getStoryPreviewUserMessageEn,
  getFallbackStoryPreviewEn,
} from '@/lib/ai/prompts/en/whiteboard/generate-story-preview.prompts';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

/**
 * Character in the Story Card
 */
export interface StoryCardCharacter {
  name: string;
  role: string;
  trait: string;
  isMain: boolean;
}

/**
 * Setting in the Story Card
 */
export interface StoryCardSetting {
  name: string;
  description: string;
}

/**
 * Relationship between story elements
 */
export interface StoryCardRelationship {
  from: string;
  to: string;
  type: string;
  fromType: 'character' | 'setting' | 'conflict' | 'object';
  toType: 'character' | 'setting' | 'conflict' | 'object';
}

/**
 * Complete Story Card data
 */
export interface StoryCard {
  characters: StoryCardCharacter[];
  settings: StoryCardSetting[];
  centralConflict: string;
  relationships: StoryCardRelationship[];
  genre: string;
  subgenres: string[];
  tones: string[];
  timePeriod?: string;
}

/**
 * Blurb data
 */
export interface StoryPreviewBlurb {
  full: string;
  hook: string;
  centralQuestion: string;
}

/**
 * Suggested topic for improvement
 */
export type SuggestedTopic = 'characters' | 'plot' | 'setting' | 'audience' | 'conflict' | 'tone';

/**
 * Readiness feedback from AI
 */
export interface ReadinessFeedback {
  isReady: boolean;
  message: string;
  suggestedTopic?: SuggestedTopic;
}

/**
 * Complete Story Preview data
 */
export interface StoryPreviewData {
  storyCard: StoryCard;
  blurb: StoryPreviewBlurb;
  suggestedTitle: string;
  readinessFeedback: ReadinessFeedback;
}

// ============================================================================
// REQUEST / RESULT INTERFACES
// ============================================================================

/**
 * Request interface for GenerateStoryPreviewUseCase
 */
export interface GenerateStoryPreviewRequest extends BaseAIRequest<string> {
  conversationHistory: ConversationMessage[];
  bookLanguage?: Locale;
  bookType?: BookType;
  model: string;
}

/**
 * Result interface for GenerateStoryPreviewUseCase
 */
export interface GenerateStoryPreviewResult extends BaseAIResult {
  preview: StoryPreviewData;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
}

// ============================================================================
// USE CASE IMPLEMENTATION
// ============================================================================

/**
 * Generate Story Preview Use Case
 *
 * Creates a complete story preview from whiteboard conversation.
 */
export class GenerateStoryPreviewUseCase extends ScribomateBaseAIUseCase<
  string,
  GenerateStoryPreviewRequest,
  GenerateStoryPreviewResult
> {
  readonly useCase: UseCase = 'whiteboard-story-preview';

  private _currentLocale: Locale = 'de';
  private _currentBookType?: BookType;
  private _previewRequest?: GenerateStoryPreviewRequest;

  protected get systemMessage(): string {
    return this._currentLocale === 'en'
      ? getStoryPreviewSystemMessageEn(this._currentBookType)
      : getStoryPreviewSystemMessageDe(this._currentBookType);
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_: string) => {
      if (!this._previewRequest) {
        return 'Generate a story preview.';
      }

      const conversationSummary = this._formatConversationHistory(
        this._previewRequest.conversationHistory
      );

      return this._currentLocale === 'en'
        ? getStoryPreviewUserMessageEn(conversationSummary)
        : getStoryPreviewUserMessageDe(conversationSummary);
    };
  }

  public async execute(request: GenerateStoryPreviewRequest): Promise<GenerateStoryPreviewResult> {
    this._previewRequest = request;
    this._currentLocale = request.bookLanguage || 'de';
    this._currentBookType = request.bookType;

    logger.info('[GenerateStoryPreview] Starting story preview generation', {
      context: 'GenerateStoryPreviewUseCase',
      metadata: {
        locale: this._currentLocale,
        bookType: this._currentBookType || 'none',
        messageCount: request.conversationHistory?.length || 0,
        model: request.model,
      },
    });

    const baseRequest = {
      ...request,
      prompt: 'generate-story-preview',
    };

    return super.execute(baseRequest);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateStoryPreviewResult {
    let previewData: StoryPreviewData;

    logger.debug('[GenerateStoryPreview] Raw AI response', {
      context: 'GenerateStoryPreviewUseCase',
      metadata: {
        rawContent: content.substring(0, 500),
        hasThinking: !!thinking,
      },
    });

    try {
      // Clean JSON from markdown code blocks
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleanContent);

      // Validate and normalize the response
      previewData = this._validateAndNormalizePreview(parsed);

      logger.info('[GenerateStoryPreview] Successfully parsed story preview', {
        context: 'GenerateStoryPreviewUseCase',
        metadata: {
          characterCount: previewData.storyCard.characters.length,
          settingCount: previewData.storyCard.settings.length,
          relationshipCount: previewData.storyCard.relationships.length,
          hasTitle: !!previewData.suggestedTitle,
          isReady: previewData.readinessFeedback.isReady,
        },
      });
    } catch (error) {
      logger.error('[GenerateStoryPreview] Failed to parse response', {
        context: 'GenerateStoryPreviewUseCase',
        metadata: {
          content: content.substring(0, 300),
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      });

      // Return localized fallback
      previewData = this._currentLocale === 'en'
        ? getFallbackStoryPreviewEn()
        : getFallbackStoryPreviewDe();
    }

    return {
      preview: previewData,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }

  /**
   * Validate and normalize the parsed preview data
   */
  private _validateAndNormalizePreview(parsed: any): StoryPreviewData {
    // Validate storyCard
    if (!parsed.storyCard || typeof parsed.storyCard !== 'object') {
      throw new Error('Missing or invalid storyCard');
    }

    const storyCard: StoryCard = {
      characters: this._validateCharacters(parsed.storyCard.characters),
      settings: this._validateSettings(parsed.storyCard.settings),
      centralConflict: parsed.storyCard.centralConflict || 'Unknown conflict',
      relationships: this._validateRelationships(parsed.storyCard.relationships),
      genre: parsed.storyCard.genre || 'Fiction',
      subgenres: Array.isArray(parsed.storyCard.subgenres)
        ? parsed.storyCard.subgenres.slice(0, 2)
        : [],
      tones: Array.isArray(parsed.storyCard.tones)
        ? parsed.storyCard.tones.slice(0, 3)
        : [],
      timePeriod: parsed.storyCard.timePeriod,
    };

    // Validate blurb
    const blurb: StoryPreviewBlurb = {
      full: parsed.blurb?.full || 'No blurb available.',
      hook: parsed.blurb?.hook || '',
      centralQuestion: parsed.blurb?.centralQuestion || '',
    };

    // Validate suggestedTitle
    const suggestedTitle = parsed.suggestedTitle || 'Untitled';

    // Validate readinessFeedback
    const readinessFeedback: ReadinessFeedback = {
      isReady: Boolean(parsed.readinessFeedback?.isReady),
      message: parsed.readinessFeedback?.message || 'Continue developing your story.',
      suggestedTopic: this._validateSuggestedTopic(parsed.readinessFeedback?.suggestedTopic),
    };

    return {
      storyCard,
      blurb,
      suggestedTitle,
      readinessFeedback,
    };
  }

  /**
   * Validate characters array
   */
  private _validateCharacters(characters: any): StoryCardCharacter[] {
    if (!Array.isArray(characters) || characters.length === 0) {
      return [{ name: 'Unknown', role: 'Protagonist', trait: 'mysterious', isMain: true }];
    }

    return characters
      .slice(0, 5)
      .map((char: any) => ({
        name: char.name || 'Unknown',
        role: char.role || 'Character',
        trait: char.trait || 'undefined',
        isMain: Boolean(char.isMain),
      }));
  }

  /**
   * Validate settings array
   */
  private _validateSettings(settings: any): StoryCardSetting[] {
    if (!Array.isArray(settings) || settings.length === 0) {
      return [{ name: 'Unknown Location', description: 'A mysterious place' }];
    }

    return settings
      .slice(0, 3)
      .map((setting: any) => ({
        name: setting.name || 'Unknown',
        description: setting.description || '',
      }));
  }

  /**
   * Validate relationships array
   */
  private _validateRelationships(relationships: any): StoryCardRelationship[] {
    if (!Array.isArray(relationships)) {
      return [];
    }

    const validTypes = ['character', 'setting', 'conflict', 'object'];

    return relationships
      .slice(0, 6)
      .filter((rel: any) =>
        rel.from &&
        rel.to &&
        rel.type &&
        validTypes.includes(rel.fromType) &&
        validTypes.includes(rel.toType)
      )
      .map((rel: any) => ({
        from: rel.from,
        to: rel.to,
        type: rel.type,
        fromType: rel.fromType as StoryCardRelationship['fromType'],
        toType: rel.toType as StoryCardRelationship['toType'],
      }));
  }

  /**
   * Validate suggested topic
   */
  private _validateSuggestedTopic(topic: any): SuggestedTopic | undefined {
    const validTopics: SuggestedTopic[] = ['characters', 'plot', 'setting', 'audience', 'conflict', 'tone'];
    if (topic && validTopics.includes(topic)) {
      return topic;
    }
    return undefined;
  }

  /**
   * Format conversation history for prompt
   */
  private _formatConversationHistory(history: ConversationMessage[]): string {
    if (!history || history.length === 0) {
      return 'No conversation history available.';
    }

    return history
      .map((msg) => {
        const role = msg.role === 'user'
          ? (this._currentLocale === 'en' ? 'User' : 'Nutzer')
          : (this._currentLocale === 'en' ? 'Assistant' : 'Assistent');
        return `${role}: ${msg.content}`;
      })
      .join('\n\n');
  }
}

export const generateStoryPreviewUseCase = new GenerateStoryPreviewUseCase();
