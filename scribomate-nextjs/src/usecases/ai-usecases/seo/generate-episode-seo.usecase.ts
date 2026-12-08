/**
 * GenerateEpisodeSeoUseCase
 *
 * @deprecated This UseCase is deprecated. Use GenerateBookSeoUseCase with episodeId instead.
 *
 * Episode SEO should be stored in the linked book's book_data.book.seo, not in episode_data.seo.
 * The Book-SEO endpoint now accepts an optional episodeId parameter which adds the series context
 * (YouTube Hybrid suffix: "| SeriesName #EpisodeNumber").
 *
 * Migration path:
 * - Call /api/ai/seo/book/generate with { bookId, episodeId, model }
 * - SEO will be saved to book_data.book.seo with series branding
 *
 * This file is kept for backwards compatibility but should not be used for new code.
 *
 * Output:
 * - title: SEO-optimized title with series branding
 * - description: YouTube-optimized description with playlist links
 * - tags: SEO keywords including series-specific tags
 * - videoFilename: Suggested filename with episode number
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SeoMetadata } from '@/types/series.types';

export interface EpisodeSeoInput {
  /** Episode title */
  episodeTitle: string;
  /** Episode number in series */
  episodeNumber: number;
  /** Episode description/summary */
  episodeDescription?: string;
  /** Series title for branding */
  seriesTitle: string;
  /** Series genre */
  genre?: string;
  /** Series setting */
  setting?: string;
  /** Target audience */
  audience?: string;
  /** Book type (childrens_book, etc.) */
  bookType?: string;
  /** Previous episodes for context (optional) */
  previousEpisodes?: Array<{ number: number; title: string; summary?: string }>;
}

export interface GenerateEpisodeSeoRequest extends BaseEntityCreatorRequest {
  prompt: EpisodeSeoInput;
  bookLanguage?: Locale;
}

export interface GenerateEpisodeSeoResult extends BaseAIResult {
  generatedContent: string;
  seo: SeoMetadata;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class GenerateEpisodeSeoUseCase extends EntityCreatorBaseUseCase<
  GenerateEpisodeSeoRequest,
  GenerateEpisodeSeoResult
> {
  readonly useCase: UseCase = 'generate-episode-seo-metadata';

  protected override getUseCaseRetries(): number { return 2; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  protected getEntityName(): string {
    return 'episode-seo-metadata';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? `Du bist ein SEO-Experte für YouTube-Serien.
Du erstellst optimierte Metadaten für Episoden nach dem YouTube Hybrid-Modell:
- Titel: Hook vorne, Serie hinten mit Episodennummer
  Format: "[Was passiert]: [Episode-Kontext] | [Serienname] #[Nr]"
- Beschreibung: Teaser + Playlist-Hinweis + Navigation
- Tags: Mix aus Episode-spezifisch und Serien-übergreifend
- Dateiname: Mit Serienprefix und Episodennummer

Antworte IMMER als JSON-Objekt.`
      : `You are an SEO expert for YouTube series.
You create optimized metadata for episodes using the YouTube Hybrid model:
- Title: Hook first, series branding at end with episode number
  Format: "[What happens]: [Episode context] | [Series Name] #[Nr]"
- Description: Teaser + playlist reference + navigation
- Tags: Mix of episode-specific and series-wide
- Filename: With series prefix and episode number

ALWAYS respond as a JSON object.`;
  }

  /**
   * Override getSystemMessage since there's no prompt template for this entity.
   */
  protected override getSystemMessage(_request?: GenerateEpisodeSeoRequest): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected formatUserMessage(input: EpisodeSeoInput): string {
    const locale = this._currentLocale;
    const previousEps = input.previousEpisodes
      ?.map((ep) => `  - #${ep.number}: ${ep.title}${ep.summary ? ` (${ep.summary})` : ''}`)
      .join('\n') || '';

    if (locale === 'de') {
      return `Erstelle SEO-Metadaten für diese Serien-Episode:

EPISODEN-INFORMATIONEN:
- Titel: ${input.episodeTitle}
- Episode Nr: ${input.episodeNumber}
${input.episodeDescription ? `- Beschreibung: ${input.episodeDescription}` : ''}

SERIEN-INFORMATIONEN:
- Serienname: ${input.seriesTitle}
${input.genre ? `- Genre: ${input.genre}` : ''}
${input.setting ? `- Setting: ${input.setting}` : ''}
${input.audience ? `- Zielgruppe: ${input.audience}` : ''}
${input.bookType ? `- Buchtyp: ${input.bookType}` : ''}
${previousEps ? `\nVORHERIGE EPISODEN:\n${previousEps}` : ''}

ANFORDERUNGEN:
1. title: Max 100 Zeichen. YouTube Hybrid-Formel - EXAKT dieses Format:
   "[Hook/Was passiert]: [Kurzer Kontext] | ${input.seriesTitle} #${input.episodeNumber}"

   WICHTIG: Der Suffix "| ${input.seriesTitle} #${input.episodeNumber}" ist PFLICHT!

   Beispiel: "Das Monster erwacht: Ein gefährlicher Traum | Bibo Abenteuer #3"
   NICHT: "Das Monster erwacht: Ein gefährlicher Traum" (FALSCH - Suffix fehlt!)

2. description: Max 500 Zeichen. Struktur:
   - Zeile 1-2: Fesselnder Teaser (Was passiert in dieser Episode?)
   - Zeile 3: "📺 Alle Episoden: [Playlist-Platzhalter]"
   - Zeile 4-5: Hashtags

3. tags: Array mit 10-15 Keywords:
   - Serien-Tags: "${input.seriesTitle}", "Episode ${input.episodeNumber}"
   - Genre-Tags: basierend auf Genre/Setting
   - Allgemeine Tags: "Hörbuch", "Geschichte für Kinder", etc.

4. videoFilename: Mit Serie und Episodennummer
   Format: "${input.seriesTitle.toLowerCase().replace(/\s+/g, '-')}-ep${String(input.episodeNumber).padStart(2, '0')}-[kurzer-titel].mp4"

Antworte NUR mit dem JSON-Objekt:
{
  "title": "...",
  "description": "...",
  "tags": ["...", "..."],
  "videoFilename": "..."
}`;
    }

    return `Create SEO metadata for this series episode:

EPISODE INFORMATION:
- Title: ${input.episodeTitle}
- Episode No: ${input.episodeNumber}
${input.episodeDescription ? `- Description: ${input.episodeDescription}` : ''}

SERIES INFORMATION:
- Series Name: ${input.seriesTitle}
${input.genre ? `- Genre: ${input.genre}` : ''}
${input.setting ? `- Setting: ${input.setting}` : ''}
${input.audience ? `- Audience: ${input.audience}` : ''}
${input.bookType ? `- Book Type: ${input.bookType}` : ''}
${previousEps ? `\nPREVIOUS EPISODES:\n${previousEps}` : ''}

REQUIREMENTS:
1. title: Max 100 characters. YouTube Hybrid formula - EXACTLY this format:
   "[Hook/What happens]: [Short context] | ${input.seriesTitle} #${input.episodeNumber}"

   IMPORTANT: The suffix "| ${input.seriesTitle} #${input.episodeNumber}" is MANDATORY!

   Example: "The Monster Awakens: A Dangerous Dream | Bibo Adventures #3"
   NOT: "The Monster Awakens: A Dangerous Dream" (WRONG - suffix missing!)

2. description: Max 500 characters. Structure:
   - Line 1-2: Engaging teaser (What happens in this episode?)
   - Line 3: "📺 All episodes: [Playlist placeholder]"
   - Line 4-5: Hashtags

3. tags: Array with 10-15 keywords:
   - Series tags: "${input.seriesTitle}", "Episode ${input.episodeNumber}"
   - Genre tags: based on genre/setting
   - General tags: "Audiobook", "Kids Story", etc.

4. videoFilename: With series and episode number
   Format: "${input.seriesTitle.toLowerCase().replace(/\s+/g, '-')}-ep${String(input.episodeNumber).padStart(2, '0')}-[short-title].mp4"

Respond ONLY with the JSON object:
{
  "title": "...",
  "description": "...",
  "tags": ["...", "..."],
  "videoFilename": "..."
}`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateEpisodeSeoResult {
    try {
      // Clean potential markdown code blocks
      const cleanContent = content
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

      const parsed = JSON.parse(cleanContent) as {
        title: string;
        description: string;
        tags: string[];
        videoFilename: string;
      };

      // Validate required fields
      if (!parsed.title || !parsed.description || !parsed.tags || !parsed.videoFilename) {
        throw new Error('Missing required SEO fields');
      }

      // Extract input from current request for suffix validation
      const input = this.currentRequest?.prompt as EpisodeSeoInput | undefined;
      let finalTitle = parsed.title;

      // Ensure title has the series suffix (YouTube Hybrid-Formel)
      if (input?.seriesTitle && input?.episodeNumber) {
        const expectedSuffix = `| ${input.seriesTitle} #${input.episodeNumber}`;
        if (!finalTitle.includes(expectedSuffix) && !finalTitle.includes(`#${input.episodeNumber}`)) {
          // Append suffix if missing, but respect max length
          const suffixToAppend = ` | ${input.seriesTitle} #${input.episodeNumber}`;
          const maxTitleLength = 100 - suffixToAppend.length;
          const baseTitle = finalTitle.slice(0, maxTitleLength).trim();
          finalTitle = `${baseTitle}${suffixToAppend}`;
        }
      }

      const seo: SeoMetadata = {
        title: finalTitle.slice(0, 100),
        description: parsed.description.slice(0, 5000),
        tags: parsed.tags.slice(0, 30),
        videoFilename: this.sanitizeFilename(parsed.videoFilename),
        generatedAt: new Date().toISOString(),
      };

      return {
        generatedContent: content,
        seo,
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to parse episode SEO metadata — will retry if configured', {
        context: this.constructor.name,
        metadata: { error: errorMsg },
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Episode SEO metadata generation failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        seo: {
          title: '',
          description: '',
          tags: [],
          videoFilename: '',
          generatedAt: new Date().toISOString(),
        },
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    }
  }

  /**
   * Sanitize filename for safe upload
   */
  private sanitizeFilename(filename: string): string {
    return filename
      .toLowerCase()
      .replace(/[^a-z0-9-_.]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 200);
  }
}

export const generateEpisodeSeoUseCase = new GenerateEpisodeSeoUseCase();
