/**
 * ExtractLoreFactsUseCase
 *
 * Extracts new facts from written content to add to WorldLore.
 * Used in Section Creator before generating summary to capture established facts.
 *
 * The AI performs semantic matching against existing facts to avoid duplicates.
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type {
  WorldLore,
  ExtractedLoreFacts,
  LoreFact,
  LoreFactCategory,
  LoreFactSource,
} from '@/types/world-lore.types';
import { createLoreFact } from '@/types/world-lore.types';

/**
 * Context for the section being extracted from
 */
export interface SectionContext {
  /** Title of the section */
  title: string;
  /** Episode number */
  episodeNumber: number;
}

/**
 * Request interface for fact extraction
 */
export interface ExtractLoreFactsRequest extends BaseEntityCreatorRequest {
  /** Input for fact extraction */
  prompt: ExtractLoreInput;
  /** Book language for localized prompts */
  bookLanguage?: Locale;
}

/**
 * Input structure for fact extraction
 */
export interface ExtractLoreInput {
  /** The WorldLore to match against */
  worldLore: WorldLore;
  /** The section content to extract from */
  sectionContent: string;
  /** Context about the section */
  sectionContext: SectionContext;
}

/**
 * Result interface for fact extraction
 */
export interface ExtractLoreFactsResult extends BaseAIResult {
  generatedContent: string;
  extractedFacts: ExtractedLoreFacts;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Raw fact from LLM response
 */
interface RawLoreFact {
  fact?: string;
  Fakt?: string;
  category?: string;
  Kategorie?: string;
}

/**
 * Raw extraction result from LLM
 */
interface RawExtractionResult {
  new_facts?: RawLoreFact[];
  newFacts?: RawLoreFact[];
  Neue_Fakten?: RawLoreFact[];
  matched_existing?: string[];
  matchedExisting?: string[];
  Uebereinstimmende_Fakten?: string[];
}

/**
 * Valid fact categories
 */
const VALID_FACT_CATEGORIES: LoreFactCategory[] = ['name', 'event', 'relationship', 'detail'];

/**
 * UseCase for extracting facts from content.
 */
export class ExtractLoreFactsUseCase extends EntityCreatorBaseUseCase<
  ExtractLoreFactsRequest,
  ExtractLoreFactsResult
> {
  readonly useCase: UseCase = 'extract-lore-facts';


  protected getEntityName(): string {
    return 'loreExtraction';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Weltenbau. Extrahiere wichtige Fakten aus dem Text für die Konsistenzverfolgung.'
      : 'You are an expert in world-building. Extract important facts from the text for consistency tracking.';
  }

  /**
   * Format the extraction input as a user message.
   */
  protected formatUserMessage(input: ExtractLoreInput): string {
    const { worldLore, sectionContent, sectionContext } = input;
    const isGerman = this._currentLocale === 'de';

    const parts: string[] = [];

    // Add existing facts for matching
    if (worldLore.facts.length > 0) {
      parts.push(isGerman ? '## Bestehende Fakten' : '## Existing Facts');
      parts.push(isGerman
        ? 'Diese Fakten wurden bereits in früheren Abschnitten etabliert:'
        : 'These facts have already been established in earlier sections:'
      );
      parts.push('');
      worldLore.facts.forEach((fact, i) => {
        parts.push(`${i + 1}. [${fact.id}] ${fact.fact} (${fact.category})`);
      });
      parts.push('');
    }

    // Add section content
    parts.push(isGerman ? '## Zu analysierender Text' : '## Text to Analyze');
    parts.push(isGerman
      ? `Episode ${sectionContext.episodeNumber}, Abschnitt: "${sectionContext.title}"`
      : `Episode ${sectionContext.episodeNumber}, Section: "${sectionContext.title}"`
    );
    parts.push('');
    parts.push('```');
    parts.push(sectionContent);
    parts.push('```');
    parts.push('');

    // Add instructions
    parts.push(isGerman ? '## Aufgabe' : '## Task');
    parts.push(isGerman
      ? `Extrahiere wichtige neue Fakten aus dem Text:
- **Namen**: Neue Charakternamen, Ortsnamen, Gegenstandsnamen
- **Ereignisse**: Wichtige Ereignisse, die in der Geschichte passieren
- **Beziehungen**: Beziehungen zwischen Charakteren oder Entitäten
- **Details**: Wichtige Details über die Welt oder Charaktere

Vergleiche mit den bestehenden Fakten und markiere, welche bereits existieren (matched_existing).
Nur wirklich NEUE Fakten sollten in new_facts aufgenommen werden.`
      : `Extract important new facts from the text:
- **Names**: New character names, place names, item names
- **Events**: Important events that happen in the story
- **Relationships**: Relationships between characters or entities
- **Details**: Important details about the world or characters

Compare with existing facts and mark which already exist (matched_existing).
Only truly NEW facts should be included in new_facts.`
    );

    return parts.join('\n');
  }

  /**
   * Store current section context for ID generation
   */
  private currentSectionContext?: SectionContext;

  /**
   * Override execute to capture section context.
   */
  public override async execute(request: ExtractLoreFactsRequest): Promise<ExtractLoreFactsResult> {
    const input = request.prompt as ExtractLoreInput;
    this.currentSectionContext = input.sectionContext;
    return super.execute(request);
  }

  /**
   * Transform LLM response to ExtractedLoreFacts.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ExtractLoreFactsResult {
    let extractedFacts: ExtractedLoreFacts;

    try {
      const rawData = JSON.parse(content) as RawExtractionResult;
      extractedFacts = this.transformRawExtraction(rawData);
    } catch (error) {
      logger.error('Failed to parse fact extraction response', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content,
        },
      });

      // Fallback: no facts extracted
      extractedFacts = {
        newFacts: [],
        matchedExisting: [],
      };
    }

    return {
      generatedContent: content,
      extractedFacts,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }

  /**
   * Transform raw LLM response to typed ExtractedLoreFacts.
   */
  private transformRawExtraction(raw: RawExtractionResult): ExtractedLoreFacts {
    const rawFacts = raw.new_facts ?? raw.newFacts ?? raw.Neue_Fakten ?? [];
    const matchedExisting =
      raw.matched_existing ?? raw.matchedExisting ?? raw.Uebereinstimmende_Fakten ?? [];

    const source: LoreFactSource = {
      episodeNumber: this.currentSectionContext?.episodeNumber ?? 1,
      sectionTitle: this.currentSectionContext?.title,
    };

    const newFacts: LoreFact[] = rawFacts.map((f) => this.transformFact(f, source));

    return {
      newFacts,
      matchedExisting,
    };
  }

  /**
   * Transform a raw fact to typed LoreFact.
   */
  private transformFact(raw: RawLoreFact, source: LoreFactSource): LoreFact {
    const factText = raw.fact ?? raw.Fakt ?? '';
    const category = this.normalizeFactCategory(raw.category ?? raw.Kategorie ?? 'detail');

    return createLoreFact(factText, category, source);
  }

  /**
   * Normalize fact category to valid enum value.
   */
  private normalizeFactCategory(category: string): LoreFactCategory {
    const normalized = category.toLowerCase();

    // Map German categories
    const categoryMap: Record<string, LoreFactCategory> = {
      name: 'name',
      namen: 'name',
      ereignis: 'event',
      ereignisse: 'event',
      beziehung: 'relationship',
      beziehungen: 'relationship',
      detail: 'detail',
      details: 'detail',
    };

    if (VALID_FACT_CATEGORIES.includes(normalized as LoreFactCategory)) {
      return normalized as LoreFactCategory;
    }

    return categoryMap[normalized] || 'detail';
  }
}

// Singleton instance
export const extractLoreFactsUseCase = new ExtractLoreFactsUseCase();
