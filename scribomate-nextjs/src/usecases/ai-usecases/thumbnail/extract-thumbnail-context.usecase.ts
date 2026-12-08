/**
 * ExtractThumbnailContextUseCase
 *
 * Story analyst pass over a book's section content. Distils the narrative
 * into four short fields used by the title/subtitle UseCases (TI02) to
 * generate Curiosity-Gap thumbnail text:
 *
 * - storyHook          The single most surprising element
 * - keyDramaticMoment  The emotional turning point
 * - emotionalArc       Three-to-five-word arc (e.g. "scared → brave")
 * - mainCharacterCore  The protagonist's defining trait
 *
 * Section texts are truncated per-section to keep token cost low —
 * Flash Lite is sufficient for this extraction.
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ThumbnailContext } from '@/types/ScribomateBookData';

/** Per-section character cap fed into the prompt. */
const SECTION_TEXT_CAP = 800;

/** Per-field character caps applied to the LLM output. */
const FIELD_CAPS = {
  storyHook: 140,
  keyDramaticMoment: 140,
  emotionalArc: 80,
  mainCharacterCore: 120,
} as const;

export interface ExtractThumbnailContextInput {
  bookTitle: string;
  sections: Array<{ name: string; content: string }>;
}

export interface ExtractThumbnailContextRequest extends BaseEntityCreatorRequest {
  prompt: ExtractThumbnailContextInput;
  bookLanguage?: Locale;
}

export interface ExtractThumbnailContextResult extends BaseAIResult {
  generatedContent: string;
  /**
   * Extracted context. `null` when LLM output cannot be parsed at all
   * (caller should fall back to "no context" path, not error).
   */
  thumbnailContext: ThumbnailContext | null;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export class ExtractThumbnailContextUseCase extends EntityCreatorBaseUseCase<
  ExtractThumbnailContextRequest,
  ExtractThumbnailContextResult
> {
  readonly useCase: UseCase = 'extract-thumbnail-context';

  protected getEntityName(): string {
    return 'thumbnail-context';
  }

  protected getFallbackSystemMessage(): string {
    return this.getSystemMessage();
  }

  protected override getSystemMessage(): string {
    return `You are a story analyst. Your task is to extract key narrative elements that will be used to craft "Curiosity Gap" thumbnail text for a YouTube video about this book.

Output a single JSON object with EXACTLY these four string fields:
{
  "storyHook": "The single most surprising or intriguing element that would make someone want to know more (max 100 chars)",
  "keyDramaticMoment": "The most emotional or dramatic turning point in the story (max 100 chars)",
  "emotionalArc": "The protagonist's emotional journey in 3-5 words (e.g. 'scared → brave → proud')",
  "mainCharacterCore": "The protagonist's defining trait relevant to this story (max 80 chars)"
}

RULES:
- Write in the BOOK's language (German for a German book, English for an English book).
- Be SPECIFIC to THIS story — do not produce generic phrases.
- Do NOT include keys other than the four above.
- Do NOT wrap the JSON in prose, markdown, or commentary.`;
  }

  protected formatUserMessage(input: ExtractThumbnailContextInput): string {
    const sectionTexts = input.sections
      .map((s, i) => `Section ${i + 1} — ${s.name}:\n${s.content.slice(0, SECTION_TEXT_CAP)}`)
      .join('\n\n---\n\n');

    return `Book: "${input.bookTitle}"

Story sections:

${sectionTexts}

Analyze the sections and respond ONLY with the JSON object described in the system message.`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ExtractThumbnailContextResult {
    const fallback: ExtractThumbnailContextResult = {
      generatedContent: content,
      thumbnailContext: null,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };

    try {
      const cleanContent = content
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

      const parsed = JSON.parse(cleanContent) as Partial<Record<keyof typeof FIELD_CAPS, unknown>>;

      const ctx: ThumbnailContext = {
        storyHook: clampString(parsed.storyHook, FIELD_CAPS.storyHook),
        keyDramaticMoment: clampString(parsed.keyDramaticMoment, FIELD_CAPS.keyDramaticMoment),
        emotionalArc: clampString(parsed.emotionalArc, FIELD_CAPS.emotionalArc),
        mainCharacterCore: clampString(parsed.mainCharacterCore, FIELD_CAPS.mainCharacterCore),
        extractedAt: new Date().toISOString(),
      };

      return { ...fallback, thumbnailContext: ctx };
    } catch (error) {
      logger.error('Failed to parse thumbnail context extraction', {
        context: this.constructor.name,
        metadata: { error: error instanceof Error ? error.message : 'Unknown error' },
      });
      return fallback;
    }
  }
}

/** Coerce unknown to a trimmed string clamped to `max` characters. */
function clampString(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

export const extractThumbnailContextUseCase = new ExtractThumbnailContextUseCase();
