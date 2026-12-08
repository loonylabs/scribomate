/**
 * SuggestThumbnailTitleUseCase
 *
 * Suggests a short, catchy thumbnail title based on book metadata + SEO data.
 * Optimized for visual impact on YouTube thumbnails (max ~40 characters).
 *
 * Output:
 * - suggestions: Array of 3 title suggestions
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { getThumbnailMood, type ThumbnailMoodId } from '@/lib/config/thumbnail';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ThumbnailContext } from '@/types/ScribomateBookData';

export interface SuggestThumbnailTitleInput {
  bookTitle: string;
  genre?: string;
  audience?: string;
  /** Target age group (e.g. "4-6") for age-appropriate tone */
  targetAgeGroup?: string;
  /** Mood/tone for the thumbnail (e.g. "cheerful", "adventurous") */
  mood?: ThumbnailMoodId;
  plot?: string;
  /** SEO title from previously generated SEO metadata */
  seoTitle?: string;
  /** SEO tags for keyword alignment */
  seoTags?: string[];
  /**
   * Story context extracted in TI01. When provided, the LLM gets
   * story-specific narrative cues instead of pattern-matching on
   * generic YouTube titles.
   */
  thumbnailContext?: ThumbnailContext | null;
  /**
   * TTI prompt of the chosen illustration in Compose mode. Coordinates
   * the title with the image — title implies what happened before/after,
   * never describes what's visible.
   */
  selectedSceneDescription?: string;
}

export interface SuggestThumbnailTitleRequest extends BaseEntityCreatorRequest {
  prompt: SuggestThumbnailTitleInput;
  bookLanguage?: Locale;
}

export interface SuggestThumbnailTitleResult extends BaseAIResult {
  generatedContent: string;
  suggestions: string[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export class SuggestThumbnailTitleUseCase extends EntityCreatorBaseUseCase<
  SuggestThumbnailTitleRequest,
  SuggestThumbnailTitleResult
> {
  readonly useCase: UseCase = 'suggest-thumbnail-title';

  protected override getUseCaseRetries(): number { return 1; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  protected getEntityName(): string {
    return 'thumbnail-title';
  }

  protected getFallbackSystemMessage(): string {
    return this.getSystemMessage();
  }

  protected override getSystemMessage(_request?: SuggestThumbnailTitleRequest): string {
    const prompt = _request?.prompt;
    const moodId = prompt?.mood;
    const targetAgeGroup = prompt?.targetAgeGroup;
    const thumbnailContext = prompt?.thumbnailContext;
    const selectedSceneDescription = prompt?.selectedSceneDescription;
    const mood = moodId ? getThumbnailMood(moodId) : undefined;

    let toneBlock = '';
    if (mood || targetAgeGroup) {
      const parts: string[] = [];
      if (mood) parts.push(`Mood: ${mood.id} — ${mood.titleGuidance}`);
      if (targetAgeGroup) parts.push(`Target audience: children ages ${targetAgeGroup}. Ensure all titles are age-appropriate.`);
      toneBlock = `\nTONE GUIDANCE (IMPORTANT — follow strictly):\n${parts.map((p) => `- ${p}`).join('\n')}\n`;
    }

    // Story context block — present only when the book has been analyzed (TI01)
    let storyBlock = '';
    if (thumbnailContext?.storyHook) {
      const lines = [
        `- Story Hook: ${thumbnailContext.storyHook}`,
        thumbnailContext.keyDramaticMoment ? `- Key Dramatic Moment: ${thumbnailContext.keyDramaticMoment}` : '',
        thumbnailContext.emotionalArc ? `- Emotional Arc: ${thumbnailContext.emotionalArc}` : '',
        thumbnailContext.mainCharacterCore ? `- Main Character: ${thumbnailContext.mainCharacterCore}` : '',
      ].filter(Boolean);
      storyBlock = `\nSTORY CONTEXT (use this for story-specific curiosity — NEVER reuse phrases verbatim):\n${lines.join('\n')}\n`;
    }

    // Scene-coordination block — only relevant in Compose mode
    let sceneBlock = '';
    if (selectedSceneDescription) {
      sceneBlock = `\nTHUMBNAIL IMAGE SHOWS: ${selectedSceneDescription.slice(0, 500)}\nCRITICAL: The title must NOT describe this image. It must imply what happened BEFORE or AFTER this moment, or what it MEANS. Create tension WITH the image — the image asks "what?", the title must withhold the "why".\n`;
    }

    const styleVariation = mood
      ? 'Suggest exactly 3 different title options with varying approaches that fit the mood'
      : 'Suggest exactly 3 different title options with varying approaches (dramatic, intriguing, emotional)';

    return `You are a YouTube thumbnail text expert specializing in the "Curiosity Gap" — the emotional pull that makes someone click.

THE CURIOSITY GAP PRINCIPLE (this is your core mandate):
A great thumbnail title does NOT describe what happens — it creates an unanswered question.
The viewer sees the image and reads the title; together they think: "I need to click to find out."

BAD (describes): "Max trifft einen Drachen" / "Max meets a dragon"
GOOD (implies):  "Was Max im Wald entdeckte..." / "What Max found in the forest..."
GOOD (promises): "Das hat alles verändert" / "It changed everything"
GOOD (incomplete): "Dann war nichts mehr wie vorher" / "Nothing was the same after that"

The title should feel like the START of a sentence the viewer must click to complete.
${storyBlock}${sceneBlock}
RULES:
- MAX 40 characters per suggestion (readability at thumbnail size)
- Use the BOOK's language (German titles for German books, English for English books)
- Be SPECIFIC to THIS story — never recycle generic YouTube patterns
- Consider SEO keywords if provided, but visual impact + curiosity outrank keywords
- ${styleVariation}
${toneBlock}
ALWAYS respond as a JSON object:
{
  "suggestions": ["Title 1", "Title 2", "Title 3"]
}`;
  }

  protected formatUserMessage(input: SuggestThumbnailTitleInput): string {
    const parts: string[] = [`Book Title: ${input.bookTitle}`];
    if (input.genre) parts.push(`Genre: ${input.genre}`);
    if (input.audience) parts.push(`Audience: ${input.audience}`);
    if (input.plot) parts.push(`Plot: ${input.plot}`);
    if (input.seoTitle) parts.push(`SEO Title: ${input.seoTitle}`);
    if (input.seoTags?.length) parts.push(`SEO Tags: ${input.seoTags.slice(0, 10).join(', ')}`);

    return `Suggest 3 short thumbnail titles for this book:\n\n${parts.join('\n')}\n\nRespond ONLY with the JSON object: { "suggestions": [...] }`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): SuggestThumbnailTitleResult {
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
        suggestions: parsed.suggestions.slice(0, 3).map((s) => s.slice(0, 60)),
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    } catch (error) {
      logger.error('Failed to parse thumbnail title suggestions', {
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

export const suggestThumbnailTitleUseCase = new SuggestThumbnailTitleUseCase();
