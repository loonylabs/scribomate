/**
 * Generate Whiteboard Story Concept UseCase
 *
 * Analyzes whiteboard conversation history and creates a structured story concept.
 * Part of the "Whiteboard Story" feature - a middle path between Story Spark and Book Creator.
 *
 * Input: Conversation history, selected length, book type, language
 * Output: Structured story concept (title, sections, characters, setting, tone)
 *
 * @module usecases/ai-usecases/whiteboard/generate-story-concept.usecase
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import {
  whiteboardStoryConceptLLMOutputSchema,
  type WhiteboardStoryConcept,
  type WhiteboardStoryConceptLLMOutput,
} from '@/shared/types/whiteboard-story.types';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';

// Localized prompts
import {
  getSystemMessage as getSystemMessageDe,
  buildConceptUserMessage as buildConceptUserMessageDe,
} from '@/lib/ai/prompts/de/whiteboard/generate-story-concept.prompts';
import {
  getSystemMessage as getSystemMessageEn,
  buildConceptUserMessage as buildConceptUserMessageEn,
} from '@/lib/ai/prompts/en/whiteboard/generate-story-concept.prompts';

// ============================================
// INPUT TYPE (what formatUserMessage receives)
// ============================================

export interface GenerateStoryConceptInput {
  conversationHistory: ConversationMessage[];
  sectionCount: number;
  bookType: string;
  targetAgeGroup?: string;
  /** Dialog density 0-100 (% dialogue vs narration) */
  dialogDensity?: number;
}

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface GenerateStoryConceptRequest extends BaseAIRequest<GenerateStoryConceptInput> {
  prompt: GenerateStoryConceptInput;
  bookLanguage: Locale;
  model: string;
}

export interface GenerateStoryConceptResult extends BaseAIResult {
  concept: WhiteboardStoryConcept;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// sectionCount (number) passed directly to prompts — no config lookup needed

// ============================================
// USECASE CLASS
// ============================================

/**
 * Generate Whiteboard Story Concept UseCase
 *
 * Follows the same pattern as GenerateWildIdeasUseCase.
 */
export class GenerateWhiteboardStoryConceptUseCase extends ScribomateBaseAIUseCase<
  GenerateStoryConceptInput,
  GenerateStoryConceptRequest,
  GenerateStoryConceptResult
> {
  readonly useCase: UseCase = 'generate-whiteboard-story-concept';

  private _currentLocale: Locale = 'de';
  private _currentBookType?: string;
  private _currentInput?: GenerateStoryConceptInput;

  // Default system message (German, no book type)
  protected get systemMessage(): string {
    return getSystemMessageDe();
  }

  /**
   * Override to inject locale-specific and book-type-specific instructions.
   */
  protected override getSystemMessage(request?: GenerateStoryConceptRequest): string {
    const bookType = request?.prompt?.bookType || this._currentBookType;
    const locale = this._currentLocale;

    if (bookType) {
      logger.debug('[GenerateStoryConceptUseCase] Using book type context', {
        context: 'GenerateStoryConceptUseCase',
        metadata: { bookType, locale },
      });
    }

    const targetAgeGroup = request?.prompt?.targetAgeGroup;
    return locale === 'en' ? getSystemMessageEn(bookType, targetAgeGroup) : getSystemMessageDe(bookType, targetAgeGroup);
  }

  /**
   * Build user message with conversation history and requirements.
   */
  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_formatted: string) => {
      if (!this._currentInput) {
        return _formatted;
      }

      const { conversationHistory, sectionCount, bookType, targetAgeGroup, dialogDensity } = this._currentInput;

      const params = {
        conversationHistory,
        bookType,
        sectionCount,
        targetAgeGroup,
        dialogDensity,
      };

      return this._currentLocale === 'en'
        ? buildConceptUserMessageEn(params)
        : buildConceptUserMessageDe(params);
    };
  }

  /**
   * Execute the use case.
   */
  public override async execute(request: GenerateStoryConceptRequest): Promise<GenerateStoryConceptResult> {
    this._currentLocale = request.bookLanguage || 'de';
    this._currentBookType = request.prompt?.bookType;
    this._currentInput = request.prompt;

    logger.debug('[GenerateStoryConceptUseCase] Starting concept generation', {
      context: 'GenerateStoryConceptUseCase',
      metadata: {
        locale: this._currentLocale,
        bookType: this._currentBookType,
        sectionCount: request.prompt?.sectionCount,
        conversationLength: request.prompt?.conversationHistory?.length,
        model: request.model,
      },
    });

    const result = await super.execute(request);

    return {
      ...result,
      concept: result.concept,
    };
  }

  /**
   * Parse LLM response into structured concept.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateStoryConceptResult {
    logger.debug('[GenerateStoryConceptUseCase] Raw AI response', {
      context: 'GenerateStoryConceptUseCase',
      metadata: {
        rawContent: content.substring(0, 200),
        contentLength: content.length,
        locale: this._currentLocale,
      },
    });

    let concept: WhiteboardStoryConceptLLMOutput;

    try {
      // Clean markdown code blocks if present
      let cleanContent = content.trim();
      if (cleanContent.startsWith('```json')) cleanContent = cleanContent.slice(7);
      if (cleanContent.startsWith('```')) cleanContent = cleanContent.slice(3);
      if (cleanContent.endsWith('```')) cleanContent = cleanContent.slice(0, -3);
      cleanContent = cleanContent.trim();

      const parsed: unknown = JSON.parse(cleanContent);

      // Normalize section indices BEFORE validation — LLM sometimes omits them.
      // This is a write-if-missing fix that makes valid output that would
      // otherwise fail the schema's `index: z.number()` check.
      if (parsed && typeof parsed === 'object' && 'sections' in parsed) {
        const sections = (parsed as { sections?: Array<{ index?: number }> }).sections;
        if (Array.isArray(sections)) {
          sections.forEach((section, idx) => {
            if (section.index === undefined) section.index = idx;
          });
        }
      }

      // Single-source validation via Zod — every Phase-A required field
      // (genre, plot, narrativeStyle, writingGuidance, character speakingStyle,
      // supporting char description/traits) is encoded in the schema.
      // Field-path-aware error messages come for free.
      const validation = whiteboardStoryConceptLLMOutputSchema.safeParse(parsed);
      if (!validation.success) {
        const issues = validation.error.issues
          .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
          .join('; ');
        throw new Error(`Invalid concept structure: ${issues}`);
      }

      concept = validation.data;

      logger.debug('[GenerateStoryConceptUseCase] Parsed concept', {
        context: 'GenerateStoryConceptUseCase',
        metadata: {
          title: concept.title,
          sectionCount: concept.sections.length,
          mainCharacter: concept.mainCharacter.name,
          supportingCount: concept.supportingCharacters.length,
          keyMomentsCount: concept.plot.keyMoments.length,
          genre: concept.genre.name,
        },
      });
    } catch (error) {
      logger.error('[GenerateStoryConceptUseCase] Failed to parse response', {
        context: 'GenerateStoryConceptUseCase',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { content: content.substring(0, 500) },
      });

      throw new Error(
        `Failed to parse story concept from AI response: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }

    return {
      concept,
      model: this.modelConfig?.name || 'unknown',
      usedPrompt,
      generatedContent: content,
      thinking,
      inputTokens: 0, // Set by base class from usage
      outputTokens: 0, // Set by base class from usage
    } as GenerateStoryConceptResult;
  }
}

// Export singleton instance
export const generateWhiteboardStoryConceptUseCase = new GenerateWhiteboardStoryConceptUseCase();
