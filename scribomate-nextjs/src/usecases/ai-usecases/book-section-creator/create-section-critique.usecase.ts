/**
 * CreateSectionCritiqueUseCase
 *
 * Analyzes section drafts and provides category-based critique.
 * Extends SectionCreatorBaseUseCase for common patterns.
 */
import { SectionCreatorBaseUseCase, BaseSectionCreatorRequest, Locale } from './section-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { SectionDraft, CritiqueCategoryResult } from '@/shared/types/wizard.types';
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { critiqueSchema } from '@/lib/ai/schemas';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Request interface for critique creation
 */
export interface CreateSectionCritiqueRequest extends BaseSectionCreatorRequest {
  draft?: SectionDraft;
  userPrompt?: string;
  styleGuide?: {
    writingStyle?: string;
    targetLength?: number;
    focusAreas?: string[];
  };
}

/**
 * Result interface for critique creation
 */
export interface CreateSectionCritiqueResult extends BaseAIResult {
  categories: CritiqueCategoryResult[];
  draftId: string;
  metadata?: {
    draftLength: number;
    averageScore: number;
    lowestScore: number;
    categoryScores: { [category: string]: number };
  };
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class CreateSectionCritiqueUseCase extends SectionCreatorBaseUseCase<
  CreateSectionCritiqueRequest,
  CreateSectionCritiqueResult
> {
  readonly useCase: UseCase = 'generate-critique';

  /** EntityTransformer for critique schema */
  private readonly transformer = new EntityTransformer<CritiqueCategoryResult[]>(critiqueSchema);

  protected getEntityName(): string {
    return 'critique';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Literaturkritiker. Erstelle detaillierte Kritiken im JSON-Format.'
      : 'You are a literary critic. Create detailed critiques in JSON format.';
  }

  /**
   * Format context using BookContextRequestParser via base class
   * Critique wraps draft content with visual markers for LLM
   */
  protected formatContext(_request: CreateSectionCritiqueRequest): string {

    // Clean draft before injecting - only keep essential fields
    // Wrap content with strong visual markers for clear LLM identification
    const cleanDraft = this.currentRequest?.draft ? {
      id: this.currentRequest.draft.id,
      title: this.currentRequest.draft.title,
      content: `
═══════════════════════════════════════
📝 TEXT ZUR BEWERTUNG (NUR DIESER TEXT!)
═══════════════════════════════════════

${this.currentRequest.draft.content}

═══════════════════════════════════════
📝 ENDE DES ZU BEWERTENDEN TEXTS
═══════════════════════════════════════
`,
      approach: this.currentRequest.draft.approach,
    } : undefined;

    // Use base class helper to inject CLEAN draft into bookContext
    const enrichedRequest = this.enrichRequestWithWizardContext(
      this.currentRequest,
      { draft: cleanDraft }
    );

    // Feature flag: Remove book context if disabled
    if (process.env.DISABLE_BOOK_CONTEXT === 'true') {
      enrichedRequest.prompt.bookContext = {
        currentDraft: enrichedRequest.prompt.bookContext.currentDraft
      };
    }

    if (!enrichedRequest.prompt.bookContext.currentDraft) {
      logger.warn('Critique requested without valid draft content', {
        context: this.constructor.name,
        metadata: {
          hasDraft: !!this.currentRequest?.draft,
          hasContent: !!this.currentRequest?.draft?.content
        }
      });
    }

    return this.contextParser.parseRequestForUseCase(
      enrichedRequest,
      'CreateSectionCritiqueUseCase'
    );
  }

  /**
   * Parse AI response and create result
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSectionCritiqueResult {
    let critiqueData: any = {};
    let categories: CritiqueCategoryResult[] = [];
    let draftId = 'unknown';

    try {
      critiqueData = JSON.parse(content);

      // Handle both formats: direct array (expected) or wrapped { categories: [...] }
      const categoriesArray = Array.isArray(critiqueData)
        ? critiqueData
        : critiqueData.categories;

      if (!categoriesArray || !Array.isArray(categoriesArray)) {
        throw new Error('Response does not contain valid categories array');
      }

      draftId = this.currentRequest?.draft?.id || 'unknown';

      // Validate and transform categories
      categories = categoriesArray.map((cat: any) => {
        const validCategory: CritiqueCategoryResult = {
          id: cat.id || `${cat.category}-${Date.now()}`,
          category: cat.category,
          categoryLabel: cat.categoryLabel || cat.category,
          score: Math.max(0, Math.min(10, Number(cat.score) || 5)),
          issues: Array.isArray(cat.issues) ? cat.issues : [],
          examples: Array.isArray(cat.examples) ? cat.examples : [],
          explanation: cat.explanation || (this._currentLocale === 'de' ? 'Keine Erklärung verfügbar' : 'No explanation available'),
          suggestions: Array.isArray(cat.suggestions) ? cat.suggestions : [],
          analyzedAt: cat.analyzedAt || new Date().toISOString()
        };
        return validCategory;
      });

      // Ensure we have all 5 expected categories
      const expectedCategories: CritiqueCategoryResult['category'][] = [
        'wordVariety', 'sentenceStructure', 'logicFlow', 'transitions', 'characterConsistency'
      ];

      for (const expectedCategory of expectedCategories) {
        if (!categories.find(c => c.category === expectedCategory)) {
          logger.warn(`Missing category in critique response: ${expectedCategory}`, {
            context: this.constructor.name
          });
        }
      }

      // Validation: Check if critique mentions characters not in draft
      this.validateCharacterReferences(categories);

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to parse critique response — will retry if configured', {
        context: this.constructor.name,
        error: errorMsg,
        metadata: { content: content.substring(0, 200) }
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Critique generation failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        categories: [],
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
        draftId,
        metadata: { draftLength: 0, averageScore: 0, lowestScore: 0, categoryScores: {} },
      };
    }

    const draftLength = this.currentRequest?.draft?.content?.length || 0;
    const scores = categories.map(c => c.score);
    const averageScore = scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 5.0;
    const lowestScore = scores.length > 0 ? Math.min(...scores) : 5.0;
    const categoryScores = categories.reduce((acc, cat) => {
      acc[cat.category] = cat.score;
      return acc;
    }, {} as { [category: string]: number });

    return {
      generatedContent: content,
      categories,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
      draftId,
      metadata: { draftLength, averageScore, lowestScore, categoryScores },
    };
  }

  /**
   * Validate that critique only references characters from the draft
   */
  private validateCharacterReferences(categories: CritiqueCategoryResult[]): void {
    const draftContent = this.currentRequest?.draft?.content || '';
    const critiqueText = JSON.stringify(categories);
    const enrichedRequest = (this.currentRequest as any)?.scribomateBookData;
    const bookCharacters: string[] = [];

    if (enrichedRequest?.characters && Array.isArray(enrichedRequest.characters)) {
      enrichedRequest.characters.forEach((char: any) => {
        if (char.name) bookCharacters.push(char.name);
      });
    }

    const invalidCharacters = bookCharacters.filter(charName =>
      critiqueText.includes(charName) && !draftContent.includes(charName)
    );

    logger.debug('Critique validation', {
      context: 'CreateSectionCritiqueUseCase',
      metadata: {
        totalBookCharacters: bookCharacters.length,
        charactersInCritique: bookCharacters.filter(c => critiqueText.includes(c)).length,
        invalidCharacters,
        validationPassed: invalidCharacters.length === 0
      }
    });

    if (invalidCharacters.length > 0) {
      logger.warn('Critique mentions characters not in draft', {
        context: 'CreateSectionCritiqueUseCase',
        metadata: { invalidCharacters, draftLength: draftContent.length }
      });
    }
  }

}

export const createSectionCritiqueUseCase = new CreateSectionCritiqueUseCase();
