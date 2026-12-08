/**
 * SuggestThumbnailSubtitleUseCase
 *
 * Suggests a short subtitle/tagline for thumbnail text overlay.
 * Uses SEO data (tags, description) to align with discoverability.
 *
 * Output:
 * - suggestions: Array of 3 subtitle suggestions
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { getThumbnailMood, type ThumbnailMoodId } from '@/lib/config/thumbnail';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ThumbnailContext } from '@/types/ScribomateBookData';

export interface SuggestThumbnailSubtitleInput {
  bookTitle: string;
  genre?: string;
  audience?: string;
  /** Target age group (e.g. "4-6") for age-appropriate tone */
  targetAgeGroup?: string;
  /** Mood/tone for the thumbnail (e.g. "cheerful", "adventurous") */
  mood?: ThumbnailMoodId;
  /** The chosen thumbnail title (to complement, not repeat) */
  thumbnailTitle?: string;
  /** SEO description for keyword context */
  seoDescription?: string;
  /** SEO tags for keyword alignment */
  seoTags?: string[];
  /**
   * Story context extracted in TI01. The subtitle uses the emotional arc
   * to add a second layer of curiosity without resolving the title's tension.
   */
  thumbnailContext?: ThumbnailContext | null;
}

export interface SuggestThumbnailSubtitleRequest extends BaseEntityCreatorRequest {
  prompt: SuggestThumbnailSubtitleInput;
  bookLanguage?: Locale;
}

export interface SuggestThumbnailSubtitleResult extends BaseAIResult {
  generatedContent: string;
  suggestions: string[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export class SuggestThumbnailSubtitleUseCase extends EntityCreatorBaseUseCase<
  SuggestThumbnailSubtitleRequest,
  SuggestThumbnailSubtitleResult
> {
  readonly useCase: UseCase = 'suggest-thumbnail-subtitle';

  protected override getUseCaseRetries(): number { return 1; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  protected getEntityName(): string {
    return 'thumbnail-subtitle';
  }

  protected getFallbackSystemMessage(): string {
    return this.getSystemMessage();
  }

  protected override getSystemMessage(_request?: SuggestThumbnailSubtitleRequest): string {
    const prompt = _request?.prompt;
    const moodId = prompt?.mood;
    const targetAgeGroup = prompt?.targetAgeGroup;
    const thumbnailContext = prompt?.thumbnailContext;
    const mood = moodId ? getThumbnailMood(moodId) : undefined;

    let toneBlock = '';
    if (mood || targetAgeGroup) {
      const parts: string[] = [];
      if (mood) parts.push(`Mood: ${mood.id} — ${mood.subtitleGuidance}`);
      if (targetAgeGroup) parts.push(`Target audience: children ages ${targetAgeGroup}. Ensure all subtitles are age-appropriate.`);
      toneBlock = `\nTONE GUIDANCE (IMPORTANT — follow strictly):\n${parts.map((p) => `- ${p}`).join('\n')}\n`;
    }

    let storyBlock = '';
    if (thumbnailContext?.emotionalArc || thumbnailContext?.mainCharacterCore) {
      const lines = [
        thumbnailContext.emotionalArc ? `- Emotional Arc: ${thumbnailContext.emotionalArc}` : '',
        thumbnailContext.mainCharacterCore ? `- Main Character: ${thumbnailContext.mainCharacterCore}` : '',
      ].filter(Boolean);
      storyBlock = `\nSTORY CONTEXT (use the emotional arc — do NOT quote it verbatim):\n${lines.join('\n')}\n`;
    }

    return `You are a YouTube thumbnail text expert. Your task is to write the SUBTITLE that sits beneath the chosen title on a video thumbnail.

THE SUBTITLE'S ROLE (Curiosity Gap):
The subtitle DEEPENS the mystery — it must NOT resolve the tension the title creates.
A great subtitle either adds a second layer of curiosity, names the emotional stakes,
or hints at consequences. It never explains the title.

BAD (resolves):  Title "Was Max im Wald entdeckte..." → Subtitle "Er fand einen Drachen"
GOOD (deepens): Title "Was Max im Wald entdeckte..." → Subtitle "Und es war nicht freundlich"
GOOD (stakes):  Title "Das hat alles verändert" → Subtitle "Eine kleine Entscheidung. Große Folgen."
${storyBlock}
RULES:
- Each suggestion must be MAX 50 characters (readability at thumbnail size)
- The subtitle complements the title — never repeats it, never resolves it
- Use the BOOK's language (German for German books, English for English books)
- Include SEO keywords naturally when they fit; never sacrifice the curiosity for keywords
- Vary the approaches: emotional stakes, consequence hint, second-layer question
- Suggest exactly 3 different subtitle options
${toneBlock}
ALWAYS respond as a JSON object:
{
  "suggestions": ["Subtitle 1", "Subtitle 2", "Subtitle 3"]
}`;
  }

  protected formatUserMessage(input: SuggestThumbnailSubtitleInput): string {
    const parts: string[] = [`Book Title: ${input.bookTitle}`];
    if (input.genre) parts.push(`Genre: ${input.genre}`);
    if (input.audience) parts.push(`Audience: ${input.audience}`);
    if (input.thumbnailTitle) parts.push(`Chosen Thumbnail Title: "${input.thumbnailTitle}"`);
    if (input.seoDescription) parts.push(`SEO Description (excerpt): ${input.seoDescription.slice(0, 300)}`);
    if (input.seoTags?.length) parts.push(`SEO Tags: ${input.seoTags.slice(0, 10).join(', ')}`);

    return `Suggest 3 short thumbnail subtitles for this book:\n\n${parts.join('\n')}\n\nRespond ONLY with the JSON object: { "suggestions": [...] }`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): SuggestThumbnailSubtitleResult {
    try {
      const cleanContent = content
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

      const parsed = JSON.parse(cleanContent) as { suggestions: string[] };

      if (!Array.isArray(parsed.suggestions) || parsed.suggestions.length === 0) {
        throw new Error('Missing suggestions array');
      }

      return {
        generatedContent: content,
        suggestions: parsed.suggestions.slice(0, 3).map((s) => s.slice(0, 80)),
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    } catch (error) {
      logger.error('Failed to parse thumbnail subtitle suggestions', {
        context: this.constructor.name,
        metadata: { error: error instanceof Error ? error.message : 'Unknown error' },
      });

      return {
        generatedContent: content,
        suggestions: [],
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    }
  }
}

export const suggestThumbnailSubtitleUseCase = new SuggestThumbnailSubtitleUseCase();
