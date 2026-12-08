/**
 * GenerateThumbnailPromptUseCase
 *
 * Generates an optimized TTI prompt for YouTube thumbnail generation.
 * Takes book metadata and outputs a prompt optimized for Imagen/TTI generation.
 *
 * Output:
 * - ttiPrompt: English, TTI-ready prompt (max 1500 chars)
 * - thumbnailConcept: Short description of the thumbnail concept
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { getThumbnailMood, type ThumbnailMoodId } from '@/lib/config/thumbnail';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ThumbnailTextConfig } from '@/types/series.types';

export interface ThumbnailPromptInput {
  bookTitle: string;
  genre?: string;
  setting?: string;
  characters?: Array<{ name: string; appearance?: string }>;
  plot?: string;
  audience?: string;
  /** High-level story hook / premise */
  storyPremise?: string;
  /** Dramatic beats from the plot */
  keyMoments?: string[];
  /** Chapter/section context with optional summaries */
  sections?: Array<{ title: string; summary?: string }>;
  /** Narrative style description */
  narrative?: string;
  /** Target age group (e.g. "4-6") for age-appropriate visual guidance */
  targetAgeGroup?: string;
  /** Mood/tone for the thumbnail (e.g. "cheerful", "adventurous") */
  mood?: ThumbnailMoodId;
  userHint?: string;
  /** Preset style rules to inject into the system message */
  presetStyleRules?: string[];
  /** Title text for negative space reservation */
  titleText?: string;
  /** Subtitle text for negative space reservation */
  subtitleText?: string;
  /** Default text position hint from preset */
  defaultTextPosition?: string;
  /** Explicit text styling configuration */
  textConfig?: ThumbnailTextConfig;
}

export interface GenerateThumbnailPromptRequest extends BaseEntityCreatorRequest {
  prompt: ThumbnailPromptInput;
  bookLanguage?: Locale;
}

export interface GenerateThumbnailPromptResult extends BaseAIResult {
  generatedContent: string;
  ttiPrompt: string;
  thumbnailConcept: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class GenerateThumbnailPromptUseCase extends EntityCreatorBaseUseCase<
  GenerateThumbnailPromptRequest,
  GenerateThumbnailPromptResult
> {
  readonly useCase: UseCase = 'generate-thumbnail-prompt';


  protected getEntityName(): string {
    return 'thumbnail-prompt';
  }

  protected getFallbackSystemMessage(_locale: Locale, hasText?: boolean, moodId?: ThumbnailMoodId, targetAgeGroup?: string): string {
    const textRule = hasText
      ? `- Include the provided title/subtitle text EXACTLY as given, rendered prominently and legibly in the image with bold, high-contrast typography
- CRITICAL: Your ttiPrompt MUST include explicit text size descriptions (e.g., "very large", "covers ~35% of the image width") exactly as specified in the user instructions. Do NOT omit or weaken the size.`
      : '- NO text in the image (YouTube overlays text separately)';

    const moodBlock = this.buildMoodGuidanceBlock(moodId, targetAgeGroup);

    return `You are a YouTube thumbnail design expert and text-to-image prompt engineer.
Your task is to create an optimized image generation prompt for a compelling YouTube thumbnail.

RULES:
- Bold, eye-catching composition with high contrast and a single focal point
- Must work at 320x180 thumbnail preview size (readable at small scale)
- Genre-appropriate mood and atmosphere
${textRule}
- Character-focused with emotional expression when possible
- Use cinematic lighting and dramatic angles
- Describe specific visual elements, not abstract concepts
- Keep the prompt under 1500 characters
- Always write the prompt in ENGLISH regardless of input language
${moodBlock}
ALWAYS respond as a JSON object with exactly these fields:
{
  "ttiPrompt": "The optimized image generation prompt in English",
  "thumbnailConcept": "A short 1-2 sentence description of the thumbnail concept"
}`;
  }

  /**
   * Build a MOOD GUIDANCE block for the system message.
   * When a mood is selected, this overrides emotional/tonal direction.
   */
  private buildMoodGuidanceBlock(moodId?: ThumbnailMoodId, targetAgeGroup?: string): string {
    const mood = moodId ? getThumbnailMood(moodId) : undefined;
    if (!mood) return '';

    const ageNote = targetAgeGroup
      ? `\nIMPORTANT: This is for a children's book (ages ${targetAgeGroup}). Ensure all visual elements are age-appropriate.`
      : '';

    return `\nMOOD & TONE (OVERRIDE — takes priority over platform rules for emotional direction):
- ${mood.ttiGuidance}${ageNote}`;
  }

  /**
   * Override getSystemMessage to inject preset-specific style rules and mood guidance.
   * When titleText/subtitleText is provided, instruct to render text in the image.
   */
  protected override getSystemMessage(_request?: GenerateThumbnailPromptRequest): string {
    const presetRules = _request?.prompt?.presetStyleRules;
    const hasText = !!_request?.prompt?.titleText || !!_request?.prompt?.subtitleText;
    const moodId = _request?.prompt?.mood;
    const targetAgeGroup = _request?.prompt?.targetAgeGroup;

    const textRule = hasText
      ? `- Include the provided title/subtitle text EXACTLY as given, rendered prominently and legibly in the image with bold, high-contrast typography
- CRITICAL: Your ttiPrompt MUST include explicit text size descriptions (e.g., "very large", "covers ~35% of the image width") exactly as specified in the user instructions. Do NOT omit or weaken the size.`
      : '- NO text in the image (text is added separately as overlay)';

    const moodBlock = this.buildMoodGuidanceBlock(moodId, targetAgeGroup);

    if (presetRules && presetRules.length > 0) {
      const rulesBlock = presetRules.map((r) => `- ${r}`).join('\n');
      return `You are a thumbnail design expert and text-to-image prompt engineer.
Your task is to create an optimized image generation prompt for a compelling thumbnail image.

PLATFORM-SPECIFIC RULES:
${rulesBlock}

GENERAL RULES:
- Genre-appropriate mood and atmosphere
${textRule}
- Character-focused with emotional expression when possible
- Describe specific visual elements, not abstract concepts
- Keep the prompt under 1500 characters
- Always write the prompt in ENGLISH regardless of input language
${moodBlock}
ALWAYS respond as a JSON object with exactly these fields:
{
  "ttiPrompt": "The optimized image generation prompt in English",
  "thumbnailConcept": "A short 1-2 sentence description of the thumbnail concept"
}`;
    }
    return this.getFallbackSystemMessage(this._currentLocale, hasText, moodId, targetAgeGroup);
  }

  protected formatUserMessage(input: ThumbnailPromptInput): string {
    const characters = input.characters
      ?.map((c) => `- ${c.name}${c.appearance ? `: ${c.appearance}` : ''}`)
      .join('\n') || '';

    // Build text section — either render text with explicit styling or reserve space
    const hasText = !!(input.titleText || input.subtitleText);
    let textSection = '';
    if (hasText) {
      const tc = input.textConfig;
      if (tc) {
        // Explicit text styling — precise instructions for TTI
        const positionLabel = tc.position.replace('-', ' ');
        const sizeMap: Record<string, string> = {
          small: 'clearly readable (title covers ~20% of image width)',
          medium: 'large and prominent (title covers ~35% of image width, like a book cover title)',
          large: 'very large, dominant headline (title covers ~50% of image width, like a movie poster title — the text should be THE most prominent element in the image, impossible to miss)',
          xl: 'extremely large, full-width headline (title covers ~65% of image width)',
          xxl: 'massive, fills most of the image width (title covers ~80% of image width)',
        };
        const sizeLabel = sizeMap[tc.size] || sizeMap.medium;

        const textParts: string[] = [];
        if (input.titleText) textParts.push(`Title: "${input.titleText}" in color ${tc.titleColor}, ${sizeLabel}`);
        if (input.subtitleText) textParts.push(`Subtitle: "${input.subtitleText}" in color ${tc.subtitleColor}, slightly smaller than title but still clearly readable`);

        const bgInstruction = tc.background.enabled
          ? `Place the text on a semi-transparent background box (color: ${tc.background.color}, ~60% opacity) for readability.`
          : 'Ensure text readability using text shadow or outline (no background box).';

        textSection = `\nTEXT IN IMAGE — EXPLICIT STYLING:
Position: ${positionLabel} area of the image.
${textParts.join('\n')}
${bgInstruction}
The text must be bold, high-contrast, and clearly legible even at thumbnail size (320x180).
Use a cinematic/impactful font style. Do NOT alter the text content.`;
      } else {
        // Legacy fallback — generic text instructions
        const position = input.defaultTextPosition && input.defaultTextPosition !== 'none'
          ? input.defaultTextPosition
          : 'top';
        const textParts: string[] = [];
        if (input.titleText) textParts.push(`Title: "${input.titleText}"`);
        if (input.subtitleText) textParts.push(`Subtitle: "${input.subtitleText}"`);
        textSection = `\nTEXT IN IMAGE:
Render the following text EXACTLY as written, with bold, high-contrast typography at the ${position} of the image.
${textParts.join('\n')}
The text must be clearly legible, use a cinematic/dramatic font style, and have good contrast against the background (use text shadow, outline, or a semi-transparent backing).`;
      }
    }

    const textInstruction = hasText
      ? `4. Renders the provided title text prominently and legibly`
      : `4. Contains NO text (text is added separately as overlay)`;

    // Mood-aware visual instruction (replaces hardcoded "dramatic lighting")
    const mood = input.mood ? getThumbnailMood(input.mood) : undefined;
    const visualInstruction = mood
      ? `3. Follows the ${mood.id} mood: visually appealing and on-tone`
      : '3. Uses dramatic lighting and vivid colors';

    // Build BOOK INFORMATION lines without empty lines
    const bookInfoLines = [
      `- Title: ${input.bookTitle}`,
      input.genre ? `- Genre: ${input.genre}` : '',
      input.setting ? `- Setting: ${input.setting}` : '',
      input.plot ? `- Plot: ${input.plot}` : '',
      input.audience ? `- Audience: ${input.audience}` : '',
      input.targetAgeGroup ? `- Target Age Group: ${input.targetAgeGroup} years` : '',
      input.narrative ? `- Narrative Style: ${input.narrative}` : '',
    ].filter(Boolean).join('\n');

    // Build optional context sections
    const premiseSection = input.storyPremise
      ? `\nSTORY PREMISE:\n${input.storyPremise}`
      : '';

    const momentsSection = input.keyMoments?.length
      ? `\nKEY MOMENTS:\n${input.keyMoments.map((m) => `- ${m}`).join('\n')}`
      : '';

    const sectionsWithSummary = input.sections?.filter((s) => s.summary);
    const chaptersSection = sectionsWithSummary?.length
      ? `\nCHAPTERS:\n${sectionsWithSummary.map((s) => `- ${s.title}: ${s.summary}`).join('\n')}`
      : '';

    return `Create a thumbnail prompt for this book:

BOOK INFORMATION:
${bookInfoLines}
${characters ? `\nCHARACTERS:\n${characters}` : ''}${premiseSection}${momentsSection}${chaptersSection}
${input.userHint ? `\nUSER HINT: ${input.userHint}` : ''}${textSection}

Create a compelling thumbnail that:
1. Instantly communicates the story's genre and mood
2. Features a strong central visual element or character
${visualInstruction}
${textInstruction}

Respond ONLY with the JSON object:
{
  "ttiPrompt": "...",
  "thumbnailConcept": "..."
}`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateThumbnailPromptResult {
    try {
      // Clean potential markdown code blocks
      const cleanContent = content
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

      const parsed = JSON.parse(cleanContent) as {
        ttiPrompt: string;
        thumbnailConcept: string;
      };

      if (!parsed.ttiPrompt) {
        throw new Error('Missing ttiPrompt field');
      }

      return {
        generatedContent: content,
        ttiPrompt: parsed.ttiPrompt.slice(0, 1500),
        thumbnailConcept: parsed.thumbnailConcept || 'Thumbnail for book',
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    } catch (error) {
      logger.error('Failed to parse thumbnail prompt response', {
        context: this.constructor.name,
        metadata: { error: error instanceof Error ? error.message : 'Unknown error' },
      });

      // Fallback: use content directly as prompt
      return {
        generatedContent: content,
        ttiPrompt: content.slice(0, 1500),
        thumbnailConcept: 'Generated thumbnail',
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    }
  }
}

export const generateThumbnailPromptUseCase = new GenerateThumbnailPromptUseCase();
