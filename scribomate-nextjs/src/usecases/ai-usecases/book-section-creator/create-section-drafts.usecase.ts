/**
 * CreateSectionDraftsUseCase
 *
 * Generates section drafts based on a beat.
 * Extends SectionCreatorBaseUseCase for common patterns.
 */
import { SectionCreatorBaseUseCase, BaseSectionCreatorRequest, Locale } from './section-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { SectionBeat, SectionDraft } from '@/shared/types/wizard.types';
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { draftsSchema } from '@/lib/ai/schemas';
import { PromptBuilderService } from '@/lib/ai/services/prompt-builder.service';
import type { BookContextMetadata } from '@/lib/ai/prompts/types';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Request interface for draft creation
 */
export interface CreateSectionDraftsRequest extends BaseSectionCreatorRequest {
  beat?: SectionBeat;
  previousSectionTransition?: string;
  nextSectionInfo?: string;
}

/**
 * Result interface for draft creation
 */
export interface CreateSectionDraftsResult extends BaseAIResult {
  draft: SectionDraft;
  beatId: string;
  metadata?: {
    basedOnSuggestion?: string;
    approach: string;
  };
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class CreateSectionDraftsUseCase extends SectionCreatorBaseUseCase<
  CreateSectionDraftsRequest,
  CreateSectionDraftsResult
> {
  readonly useCase: UseCase = 'generate-drafts';

  /** EntityTransformer for drafts schema */
  private readonly transformer = new EntityTransformer<SectionDraft[]>(draftsSchema);

  protected getEntityName(): string {
    return 'drafts';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein kreativer Autor. Erstelle Abschnitts-Entwürfe im JSON-Format.'
      : 'You are a creative author. Create section drafts in JSON format.';
  }

  /**
   * Override getSystemMessage to include contextMetadata for conditional narrative/style guidance
   */
  protected override getSystemMessage(request?: CreateSectionDraftsRequest): string {
    const bookType = this.extractBookType(request);
    const locale = request?.bookLanguage || this._currentLocale;
    const entityName = this.getEntityName();

    // Extract context data to check if narrative/style exist
    const data = this.contextParser.extractContextData(request || this.currentRequest);

    const contextMetadata: BookContextMetadata = {
      hasGenre: !!data.bookContext?.genre,
      hasSetting: !!data.bookContext?.setting,
      hasPlot: !!data.bookContext?.plot,
      hasCharacters: !!data.bookContext?.characters,
      hasNarrative: !!data.bookContext?.narrative,
      hasStyle: !!data.bookContext?.style,
      hasAudience: !!data.bookContext?.audience,
      characterCount: Array.isArray(data.bookContext?.characters) ? data.bookContext.characters.length : 0
    };

    try {
      const { systemMessage } = PromptBuilderService.buildPrompt({
        entityName,
        locale,
        userInput: '',
        bookType,
        contextMetadata, // Pass metadata for conditional guidance
      });
      return systemMessage;
    } catch (error) {
      logger.error(`Failed to build ${entityName} system message`, {
        context: this.constructor.name,
        metadata: { locale, bookType, error: error instanceof Error ? error.message : 'Unknown error' }
      });
      return this.getFallbackSystemMessage(locale);
    }
  }

  /**
   * Format context using BookContextRequestParser via base class
   * Draft generation needs PROMINENT narrative, style, and beat display at the top
   * Plus DYNAMIC writing instructions derived from narrative/style/beat with fallbacks
   */
  protected formatContext(_request: CreateSectionDraftsRequest): string {
    const data = this.contextParser.extractContextData(this.currentRequest);

    if (!data.currentBeat) {
      logger.warn('Draft requested without valid beat', {
        context: this.constructor.name,
        metadata: {
          hasBeat: !!this.currentRequest?.beat,
          hasGoal: !!this.currentRequest?.beat?.goal
        }
      });
    }

    // Compose context with draft-specific ordering:
    // 1. User instruction (if any)
    // 2. DYNAMIC writing instructions (derived from narrative/style/beat with fallbacks)
    // 3. PROMINENT narrative (CRITICAL for perspective!)
    // 4. PROMINENT style (CRITICAL for tone and voice!)
    // 5. PROMINENT current beat (CRITICAL for plot structure!)
    // 6. Current section info
    // 7. Previous sections (with full draft for continuity)
    // 8. Next sections (for transition planning) + TRANSITION from current beat
    // 9. Book context (without redundant narrative/style)
    const sections = [
      this.contextParser.formatUserInstruction(data.userInstruction),
      // NEW: Dynamic writing instructions based on narrative/style/beat with fallback hierarchy
      this.contextParser.formatWritingInstructions({
        narrative: data.bookContext?.narrative,
        style: data.bookContext?.style,
        beat: data.currentBeat,
        bookType: data.bookContext?.bookType,
        locale: this._currentLocale as 'de' | 'en',
      }),
      this.contextParser.formatNarrativeProminent(data.bookContext?.narrative),
      this.contextParser.formatStyleProminent(data.bookContext?.style),
      this.contextParser.formatCurrentBeatProminent(data.currentBeat),
      this.contextParser.formatCurrentSection(data.sectionData),
      this.contextParser.formatPreviousSections(data.previousSections, { includeFullDraft: true }),
      this.contextParser.formatNextSections(data.nextSections, data.currentBeat?.transition),
      this.contextParser.formatBookContext(data.bookContext, { exclude: ['narrative', 'style'] })
    ].filter(Boolean);

    logger.debug('Draft context composed', {
      context: this.constructor.name,
      metadata: {
        sectionCount: sections.length,
        hasBeat: !!data.currentBeat,
        hasNarrative: !!data.bookContext?.narrative,
        hasStyle: !!data.bookContext?.style,
        hasPreviousSections: (data.previousSections?.length || 0) > 0,
        hasNextSections: (data.nextSections?.length || 0) > 0,
        hasBeatSceneStyle: !!(data.currentBeat?.scenePacing || data.currentBeat?.sceneDetailLevel)
      }
    });

    return sections.join('\n');
  }

  /**
   * Parse AI response and create result
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSectionDraftsResult {
    let draftData: any = {};
    let draft: SectionDraft;
    let beatId = 'unknown';

    try {
      logger.info('Attempting to parse AI response', {
        context: this.constructor.name,
        metadata: { contentLength: content.length, preview: content.substring(0, 100) }
      });

      const parsed = JSON.parse(content);

      // Handle both response formats:
      // Format A (system prompt): [{title, content, approach}] - Array format
      // Format B (legacy): {draft: {title, content, approach}} - Object with draft property
      if (Array.isArray(parsed) && parsed.length > 0) {
        draftData = { draft: parsed[0] };
        logger.info('Parsed array format response', {
          context: this.constructor.name,
          metadata: { arrayLength: parsed.length, firstItemKeys: Object.keys(parsed[0] || {}) }
        });
      } else if (parsed.draft && typeof parsed.draft === 'object') {
        draftData = parsed;
        logger.info('Parsed object format response', {
          context: this.constructor.name,
          metadata: { keys: Object.keys(parsed) }
        });
      } else if (parsed.title && parsed.content) {
        draftData = { draft: parsed };
        logger.info('Parsed single object format response', {
          context: this.constructor.name,
          metadata: { keys: Object.keys(parsed) }
        });
      } else {
        throw new Error(`Response has unexpected structure. Got keys: ${Object.keys(parsed)}`);
      }

      beatId = draftData.beatId || this.currentRequest?.beat?.id || 'fallback';
      const suggestionId = draftData.suggestionId || draftData.draft.basedOnSuggestion;

      const isDE = this._currentLocale === 'de';
      draft = {
        id: draftData.draft.id || `draft_${Date.now()}`,
        title: draftData.draft.title || (isDE ? 'Generierter Entwurf' : 'Generated Draft'),
        content: draftData.draft.content || (isDE ? 'Kein Inhalt generiert.' : 'No content generated.'),
        basedOnSuggestion: draftData.draft.basedOnSuggestion || suggestionId,
        approach: draftData.draft.approach || 'balanced',
        generatedAt: draftData.draft.generatedAt || new Date().toISOString()
      };

      logger.info('Successfully created draft from AI response', {
        context: this.constructor.name,
        metadata: {
          draftId: draft.id,
          draftTitle: draft.title,
          contentLength: draft.content.length,
          beatId,
          approach: draft.approach
        }
      });

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to parse draft response — will retry if configured', {
        context: this.constructor.name,
        error: errorMsg,
        metadata: {
          contentLength: content.length,
          contentPreview: content.substring(0, 500),
          beatId,
        }
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Draft generation failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        draft: {
          id: `shell_draft_${Date.now()}`,
          title: '',
          content: '',
          approach: 'balanced',
          generatedAt: new Date().toISOString()
        },
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
        beatId,
        metadata: {
          basedOnSuggestion: undefined,
          approach: 'balanced'
        },
      };
    }

    return {
      generatedContent: content,
      draft,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
      beatId,
      metadata: {
        basedOnSuggestion: draft.basedOnSuggestion,
        approach: draft.approach
      },
    };
  }
}

export const createSectionDraftsUseCase = new CreateSectionDraftsUseCase();
