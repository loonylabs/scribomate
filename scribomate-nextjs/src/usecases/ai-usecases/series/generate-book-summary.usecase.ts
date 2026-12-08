/**
 * GenerateBookSummaryUseCase
 *
 * Generates a narrative summary (2-3 paragraphs) of a book/episode
 * from its section summaries. Used for series episode context in whiteboard.
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';

export interface SectionSummaryInput {
  sectionNumber: number;
  title?: string;
  summary: string;
}

export interface GenerateBookSummaryInput {
  bookTitle: string;
  genre?: string;
  sectionSummaries: SectionSummaryInput[];
}

export interface GenerateBookSummaryRequest extends BaseEntityCreatorRequest {
  prompt: GenerateBookSummaryInput;
  bookLanguage?: Locale;
}

export interface GenerateBookSummaryResult extends BaseAIResult {
  generatedContent: string;
  summary: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class GenerateBookSummaryUseCase extends EntityCreatorBaseUseCase<
  GenerateBookSummaryRequest,
  GenerateBookSummaryResult
> {
  readonly useCase: UseCase = 'generate-book-summary';


  protected getEntityName(): string {
    return 'book-summary';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Buchzusammenfassungen. Erstelle eine narrative Zusammenfassung basierend auf den Kapitelzusammenfassungen.'
      : 'You are an expert at book summarization. Create a narrative summary based on the chapter summaries provided.';
  }

  /**
   * Override getSystemMessage since there's no prompt template for this entity.
   */
  protected override getSystemMessage(_request?: GenerateBookSummaryRequest): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected formatUserMessage(input: GenerateBookSummaryInput): string {
    const locale = this._currentLocale;
    const sections = input.sectionSummaries
      .sort((a, b) => a.sectionNumber - b.sectionNumber)
      .map((s) => {
        const title = s.title ? ` — ${s.title}` : '';
        return `Chapter ${s.sectionNumber}${title}:\n${s.summary}`;
      })
      .join('\n\n');

    if (locale === 'de') {
      return `Erstelle eine zusammenhängende narrative Zusammenfassung (2-3 Absätze) für das Buch "${input.bookTitle}"${input.genre ? ` (Genre: ${input.genre})` : ''}.

Die Zusammenfassung soll:
- Den Handlungsbogen von Anfang bis Ende nachzeichnen
- Wichtige Charakterentwicklungen erwähnen
- Den Ton und die Atmosphäre des Buches einfangen
- Als Kontext für die Planung von Folge-Episoden dienen

KAPITELZUSAMMENFASSUNGEN:

${sections}

Antworte NUR mit der Zusammenfassung, ohne Überschriften oder Formatierung.`;
    }

    return `Create a cohesive narrative summary (2-3 paragraphs) for the book "${input.bookTitle}"${input.genre ? ` (Genre: ${input.genre})` : ''}.

The summary should:
- Trace the plot arc from beginning to end
- Mention key character developments
- Capture the tone and atmosphere of the book
- Serve as context for planning follow-up episodes

CHAPTER SUMMARIES:

${sections}

Respond ONLY with the summary, without headings or formatting.`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateBookSummaryResult {
    const summary = content.trim();

    if (!summary) {
      logger.warn('Empty book summary generated', { context: this.constructor.name });
    }

    return {
      generatedContent: content,
      summary,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const generateBookSummaryUseCase = new GenerateBookSummaryUseCase();
