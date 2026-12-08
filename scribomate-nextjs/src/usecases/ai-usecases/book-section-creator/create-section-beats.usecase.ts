/**
 * CreateSectionBeatUseCase
 *
 * Generates beat suggestions for a section based on book context.
 * Extends SectionCreatorBaseUseCase for common patterns.
 */
import { SectionCreatorBaseUseCase, BaseSectionCreatorRequest, Locale } from './section-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { SectionBeat, BeatSuggestion } from '@/shared/types/wizard.types';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Request interface for beat creation
 */
export interface CreateSectionBeatRequest extends BaseSectionCreatorRequest {
  pagesPerSection?: number;
  sectionSummaries?: any[];
  sectionBeats?: SectionBeat[];
  previousSectionTransition?: string;
  nextSectionInfo?: string;
}

/**
 * Result interface for beat creation
 */
export interface CreateSectionBeatResult extends BaseAIResult {
  suggestions: BeatSuggestion[];
  sectionIndex: number;
  sectionId?: string;
  metadata?: {
    totalSuggestions: number;
    selectedSuggestionId?: string;
    usedSummariesCount: number;
  };
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class CreateSectionBeatUseCase extends SectionCreatorBaseUseCase<
  CreateSectionBeatRequest,
  CreateSectionBeatResult
> {
  readonly useCase: UseCase = 'generate-beats';

  protected getEntityName(): string {
    return 'beats';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein kreativer Szenenplaner. Erstelle Beat-Vorschläge im JSON-Format.'
      : 'You are a creative scene planner. Create beat suggestions in JSON format.';
  }

  /**
   * Format context using BookContextRequestParser via base class.
   * Beat generation needs GLOBAL writing guidance (narrative/style or fallbacks)
   * so it can generate appropriate scene-specific values.
   */
  protected formatContext(_request: CreateSectionBeatRequest): string {
    const data = this.contextParser.extractContextData(this.currentRequest);

    // Compose context with beat-specific ordering:
    // 1. User instruction (if any)
    // 2. GLOBAL writing guidance (from narrative/style or BookType fallbacks)
    //    - This helps the beat generator understand the book's style to create fitting scene values
    // 3. Book context (genre, setting, characters, etc.)
    // 4. Current section info
    // 5. Previous sections (for continuity)
    // 6. Next sections (for transition planning)
    const sections = [
      this.contextParser.formatUserInstruction(data.userInstruction),
      // Global writing guidance - helps beat generate appropriate scene-specific values
      this.contextParser.formatWritingGuidanceForBeat({
        narrative: data.bookContext?.narrative,
        style: data.bookContext?.style,
        bookType: data.bookContext?.bookType,
        locale: this._currentLocale as 'de' | 'en',
      }),
      this.contextParser.formatNarrativeProminent(data.bookContext?.narrative),
      this.contextParser.formatStyleProminent(data.bookContext?.style),
      this.contextParser.formatCurrentSection(data.sectionData),
      this.contextParser.formatPreviousSections(data.previousSections),
      this.contextParser.formatNextSections(data.nextSections),
      this.contextParser.formatBookContext(data.bookContext, { exclude: ['narrative', 'style'] })
    ].filter(Boolean);

    logger.debug('Beat context composed', {
      context: this.constructor.name,
      metadata: {
        sectionCount: sections.length,
        hasNarrative: !!data.bookContext?.narrative,
        hasStyle: !!data.bookContext?.style,
        bookType: data.bookContext?.bookType,
        hasPreviousSections: (data.previousSections?.length || 0) > 0,
        hasNextSections: (data.nextSections?.length || 0) > 0,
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
  ): CreateSectionBeatResult {
    let responseData: any = {};
    let suggestions: BeatSuggestion[] = [];

    try {
      const parsed = JSON.parse(content);

      // Support both array format and object with suggestions property
      if (Array.isArray(parsed)) {
        responseData = { suggestions: parsed };
      } else if (parsed.suggestions && Array.isArray(parsed.suggestions)) {
        responseData = parsed;
      } else {
        throw new Error('Response is neither an array nor contains valid suggestions array');
      }

      suggestions = responseData.suggestions.map((suggestion: any, index: number) => ({
        id: suggestion.id || `beat-${Date.now()}-${index}`,
        description: suggestion.description || this.getDefaultDescription(index),
        beat: {
          id: suggestion.beat?.id || `beat-${Date.now()}-${index}`,
          goal: suggestion.beat?.goal || 'Section goal',
          conflict: suggestion.beat?.conflict || 'Section conflict',
          turn: suggestion.beat?.turn || 'Section development',
          contentBullets: this.parseContentBullets(suggestion.beat?.contentBullets),
          transition: suggestion.beat?.transition,
          location: suggestion.beat?.location,
          characters: Array.isArray(suggestion.beat?.characters) ? suggestion.beat.characters : undefined,
          // Scene-specific style dimensions (for writing instructions)
          scenePacing: suggestion.beat?.scenePacing,
          sceneDetailLevel: suggestion.beat?.sceneDetailLevel,
          sceneEmotionalTone: suggestion.beat?.sceneEmotionalTone,
          sceneApproach: suggestion.beat?.sceneApproach,
          sceneFocus: suggestion.beat?.sceneFocus,
          sceneProseStyle: suggestion.beat?.sceneProseStyle
        }
      }));

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to parse section beat suggestions response — will retry if configured', {
        context: this.constructor.name,
        error: errorMsg,
        metadata: { content: content.substring(0, 200) }
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Beat suggestions failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        suggestions: [],
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
        sectionIndex: 1,
        sectionId: undefined,
        metadata: {
          totalSuggestions: 0,
          usedSummariesCount: 0
        },
      };
    }

    const sectionIndex = responseData.sectionIndex || 1;
    const sectionId = responseData.sectionId;

    return {
      generatedContent: content,
      suggestions,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
      sectionIndex,
      sectionId,
      metadata: {
        totalSuggestions: suggestions.length,
        usedSummariesCount: 0
      },
    };
  }

  /**
   * Parse and validate contentBullets from AI response
   */
  private parseContentBullets(bullets: any): string[] {
    if (Array.isArray(bullets) && bullets.length > 0) {
      const validBullets = bullets
        .filter(b => {
          if (typeof b !== 'string' || b.trim().length === 0) return false;
          const wordCount = b.trim().split(/\s+/).length;
          if (wordCount > 10) {
            logger.warn('ContentBullet exceeds recommended length', {
              context: this.constructor.name,
              metadata: { bullet: b.substring(0, 50), wordCount, recommendedMax: 6 }
            });
          }
          return true;
        })
        .map(b => b.trim());

      if (validBullets.length > 0) return validBullets;
    }

    logger.warn('ContentBullets missing or invalid, using fallback', {
      context: this.constructor.name,
      metadata: { receivedBullets: bullets }
    });

    return this._currentLocale === 'de'
      ? ['Abschnitt beginnt', 'Haupthandlung entwickelt sich', 'Spannung steigt', 'Wendepunkt erreicht', 'Abschnitt schließt']
      : ['Section begins', 'Main action develops', 'Tension rises', 'Turning point reached', 'Section closes'];
  }

  private getDefaultDescription(index: number): string {
    const isDE = this._currentLocale === 'de';
    const descriptions = isDE
      ? ['Erster kreativer Ansatz für diesen Abschnitt', 'Alternativer kreativer Ansatz für diesen Abschnitt']
      : ['First creative approach for this section', 'Alternative creative approach for this section'];
    return descriptions[index] || (isDE ? `Vorschlag ${index + 1}` : `Suggestion ${index + 1}`);
  }
}

export const createSectionBeatsUseCase = new CreateSectionBeatUseCase();
