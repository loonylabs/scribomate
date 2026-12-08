/**
 * Generate Whiteboard Story Section UseCase
 *
 * Generates a single section based on the concept and previous sections.
 * Called sequentially by WhiteboardStoryService orchestrator.
 *
 * Input: Concept, section index, previous sections, book type, length
 * Output: Generated section with title, content, and word count
 *
 * @module usecases/ai-usecases/whiteboard/generate-story-section.usecase
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import type {
  WhiteboardStoryConcept,
  SectionDensity,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';
import { getWordCountTarget } from '@/lib/config/whiteboard-story/word-count.config';

// Localized prompts
import {
  getSystemMessage as getSystemMessageDe,
  buildSectionUserMessage as buildSectionUserMessageDe,
} from '@/lib/ai/prompts/de/whiteboard/generate-story-section.prompts';
import {
  getSystemMessage as getSystemMessageEn,
  buildSectionUserMessage as buildSectionUserMessageEn,
} from '@/lib/ai/prompts/en/whiteboard/generate-story-section.prompts';

// ============================================
// INPUT TYPE (what formatUserMessage receives)
// ============================================

export interface GenerateStorySectionInput {
  concept: WhiteboardStoryConcept;
  characters: CharacterDetail[];
  sectionIndex: number;
  previousSections: GeneratedWhiteboardSection[];
  bookType: string;
  sectionDensity?: SectionDensity;
  targetAgeGroup?: string;
  /** Dialog density 0-100 (% dialogue vs narration) */
  dialogDensity?: number;
}

// ============================================
// REQUEST / RESULT TYPES
// ============================================

export interface GenerateStorySectionRequest extends BaseAIRequest<GenerateStorySectionInput> {
  prompt: GenerateStorySectionInput;
  bookLanguage: Locale;
  model: string;
}

export interface GenerateStorySectionResult extends BaseAIResult {
  section: GeneratedWhiteboardSection;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

/**
 * Generate Whiteboard Story Section UseCase
 *
 * Follows the same pattern as GenerateWhiteboardStoryConceptUseCase.
 */
export class GenerateWhiteboardStorySectionUseCase extends ScribomateBaseAIUseCase<
  GenerateStorySectionInput,
  GenerateStorySectionRequest,
  GenerateStorySectionResult
> {
  readonly useCase: UseCase = 'generate-whiteboard-story-section';

  private _currentLocale: Locale = 'de';
  private _currentBookType?: string;
  private _currentInput?: GenerateStorySectionInput;

  // Default system message (German, no book type)
  protected get systemMessage(): string {
    return getSystemMessageDe();
  }

  /**
   * Override to inject locale-specific and book-type-specific instructions.
   */
  protected override getSystemMessage(request?: GenerateStorySectionRequest): string {
    const bookType = request?.prompt?.bookType || this._currentBookType;
    const locale = this._currentLocale;

    if (bookType) {
      logger.debug('[GenerateStorySectionUseCase] Using book type context', {
        context: 'GenerateStorySectionUseCase',
        metadata: { bookType, locale },
      });
    }

    const targetAgeGroup = request?.prompt?.targetAgeGroup;
    const dialogDensity = request?.prompt?.dialogDensity;
    return locale === 'en' ? getSystemMessageEn(bookType, targetAgeGroup, dialogDensity) : getSystemMessageDe(bookType, targetAgeGroup, dialogDensity);
  }

  /**
   * Build user message with concept, section info, and previous sections.
   */
  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_formatted: string) => {
      if (!this._currentInput) {
        return _formatted;
      }

      const { concept, characters, sectionIndex, previousSections, bookType, sectionDensity, targetAgeGroup, dialogDensity } = this._currentInput;
      const currentSection = concept.sections[sectionIndex];

      if (!currentSection) {
        throw new Error(`Section at index ${sectionIndex} not found in concept`);
      }

      const targetWordCount = getWordCountTarget(bookType, sectionDensity);

      const params = {
        concept,
        characters,
        sectionIndex,
        sectionTitle: currentSection.title,
        sectionOutline: currentSection.outline,
        totalSections: concept.sections.length,
        previousSections,
        targetWordCount,
        bookType,
        targetAgeGroup,
        dialogDensity,
      };

      return this._currentLocale === 'en'
        ? buildSectionUserMessageEn(params)
        : buildSectionUserMessageDe(params);
    };
  }

  /**
   * Execute the use case.
   */
  public override async execute(request: GenerateStorySectionRequest): Promise<GenerateStorySectionResult> {
    this._currentLocale = request.bookLanguage || 'de';
    this._currentBookType = request.prompt?.bookType;
    this._currentInput = request.prompt;

    const sectionIndex = request.prompt?.sectionIndex ?? 0;
    const totalSections = request.prompt?.concept?.sections?.length ?? 0;

    logger.debug('[GenerateStorySectionUseCase] Starting section generation', {
      context: 'GenerateStorySectionUseCase',
      metadata: {
        locale: this._currentLocale,
        bookType: this._currentBookType,
        sectionIndex,
        totalSections,
        previousSectionsCount: request.prompt?.previousSections?.length ?? 0,
        model: request.model,
      },
    });

    const result = await super.execute(request);

    return {
      ...result,
      section: result.section,
    };
  }

  /**
   * Parse LLM response into structured section.
   *
   * The AI returns JSON: {"content": "..."}
   * This method parses it and extracts the content field.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateStorySectionResult {
    const input = this._currentInput;
    const sectionIndex = input?.sectionIndex ?? 0;
    const sectionTitle = input?.concept?.sections[sectionIndex]?.title ?? `Section ${sectionIndex + 1}`;

    logger.debug('[GenerateStorySectionUseCase] Raw AI response', {
      context: 'GenerateStorySectionUseCase',
      metadata: {
        contentLength: content.length,
        locale: this._currentLocale,
        sectionIndex,
        sectionTitle,
        rawContentPreview: content.substring(0, 200),
      },
    });

    // Clean markdown code blocks if present (same pattern as concept use case)
    let cleanContent = content.trim();
    if (cleanContent.startsWith('```json')) cleanContent = cleanContent.slice(7);
    if (cleanContent.startsWith('```')) cleanContent = cleanContent.slice(3);
    if (cleanContent.endsWith('```')) cleanContent = cleanContent.slice(0, -3);
    cleanContent = cleanContent.trim();

    // Parse JSON response - AI returns {"content": "..."}
    let sectionContent: string;
    try {
      const parsed = JSON.parse(cleanContent);
      if (!parsed.content || typeof parsed.content !== 'string') {
        throw new Error('Missing or invalid content field in JSON response');
      }
      sectionContent = parsed.content;

      logger.debug('[GenerateStorySectionUseCase] Parsed JSON content', {
        context: 'GenerateStorySectionUseCase',
        metadata: {
          parsedContentLength: sectionContent.length,
        },
      });
    } catch (error) {
      // Fallback: If not JSON, use raw content (for backwards compatibility)
      logger.warn('[GenerateStorySectionUseCase] Failed to parse JSON, using raw content', {
        context: 'GenerateStorySectionUseCase',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: {
          cleanContentPreview: cleanContent.substring(0, 200),
        },
      });
      sectionContent = cleanContent;
    }

    // Count words (simple split on whitespace)
    const wordCount = sectionContent.split(/\s+/).filter((word) => word.length > 0).length;

    const section: GeneratedWhiteboardSection = {
      index: sectionIndex,
      title: sectionTitle,
      content: sectionContent,
      wordCount,
    };

    logger.debug('[GenerateStorySectionUseCase] Generated section', {
      context: 'GenerateStorySectionUseCase',
      metadata: {
        index: section.index,
        title: section.title,
        wordCount: section.wordCount,
      },
    });

    return {
      section,
      model: this.modelConfig?.name || 'unknown',
      usedPrompt,
      generatedContent: content,
      thinking,
      inputTokens: 0, // Set by base class from usage
      outputTokens: 0, // Set by base class from usage
    } as GenerateStorySectionResult;
  }
}

// Export singleton instance
export const generateWhiteboardStorySectionUseCase = new GenerateWhiteboardStorySectionUseCase();
