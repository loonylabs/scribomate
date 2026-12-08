/**
 * GenerateSeriesSeoUseCase
 *
 * Generates SEO metadata for a YouTube playlist (series level).
 * Creates optimized title, description, and tags for the playlist page.
 *
 * Output:
 * - title: Playlist-optimized title (max 100 chars)
 * - description: YouTube playlist description with episode overview
 * - tags: SEO keywords for series discoverability
 * - videoFilename: Not used for playlists, but included for interface consistency
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SeoMetadata } from '@/types/series.types';

export interface SeriesSeoInput {
  /** Series title */
  seriesTitle: string;
  /** Series description */
  seriesDescription?: string;
  /** Genre of the series */
  genre?: string;
  /** Setting of the series */
  setting?: string;
  /** Target audience */
  audience?: string;
  /** Book type (childrens_book, etc.) */
  bookType?: string;
  /** Main plot/theme of the series */
  mainPlot?: string;
  /** Episode count */
  episodeCount: number;
  /** Episode titles and summaries for context */
  episodes?: Array<{ number: number; title: string; summary?: string }>;
}

export interface GenerateSeriesSeoRequest extends BaseEntityCreatorRequest {
  prompt: SeriesSeoInput;
  bookLanguage?: Locale;
}

export interface GenerateSeriesSeoResult extends BaseAIResult {
  generatedContent: string;
  seo: SeoMetadata;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class GenerateSeriesSeoUseCase extends EntityCreatorBaseUseCase<
  GenerateSeriesSeoRequest,
  GenerateSeriesSeoResult
> {
  readonly useCase: UseCase = 'generate-series-seo-metadata';

  protected override getUseCaseRetries(): number { return 2; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  protected getEntityName(): string {
    return 'series-seo-metadata';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? `Du bist ein SEO-Experte für YouTube-Playlists.
Du erstellst optimierte Metadaten für Serien-Playlists:
- Titel: Serienbrand + Beschreibung für Entdeckbarkeit
- Beschreibung: Übersicht der Serie, Episodenanzahl, Call-to-Action
- Tags: Mix aus Serien-spezifisch und allgemeinen Suchbegriffen

Antworte IMMER als JSON-Objekt.`
      : `You are an SEO expert for YouTube playlists.
You create optimized metadata for series playlists:
- Title: Series brand + description for discoverability
- Description: Series overview, episode count, call-to-action
- Tags: Mix of series-specific and general search terms

ALWAYS respond as a JSON object.`;
  }

  /**
   * Override getSystemMessage since there's no prompt template for this entity.
   */
  protected override getSystemMessage(_request?: GenerateSeriesSeoRequest): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected formatUserMessage(input: SeriesSeoInput): string {
    const locale = this._currentLocale;
    const episodes = input.episodes
      ?.map((ep) => `  - #${ep.number}: ${ep.title}${ep.summary ? ` - ${ep.summary}` : ''}`)
      .join('\n') || '';

    if (locale === 'de') {
      return `Erstelle SEO-Metadaten für diese YouTube-Playlist (Serie):

SERIEN-INFORMATIONEN:
- Serienname: ${input.seriesTitle}
${input.seriesDescription ? `- Beschreibung: ${input.seriesDescription}` : ''}
${input.genre ? `- Genre: ${input.genre}` : ''}
${input.setting ? `- Setting: ${input.setting}` : ''}
${input.audience ? `- Zielgruppe: ${input.audience}` : ''}
${input.bookType ? `- Buchtyp: ${input.bookType}` : ''}
${input.mainPlot ? `- Haupthandlung: ${input.mainPlot}` : ''}
- Anzahl Episoden: ${input.episodeCount}
${episodes ? `\nEPISODEN:\n${episodes}` : ''}

ANFORDERUNGEN:
1. title: Max 100 Zeichen. Serienname + kurze Beschreibung.
   Beispiel: "Bibo Abenteuer - Spannende Tiergeschichten für Kinder 🐻"

2. description: Max 1000 Zeichen. Struktur:
   - Zeile 1-2: Was ist die Serie? Worum geht es?
   - Zeile 3: "📚 ${input.episodeCount} Episoden voller Abenteuer!"
   - Zeile 4: Call-to-Action: "Abonnieren für neue Folgen!"
   - Zeile 5+: Kurze Episodenübersicht (optional)
   - Ende: Hashtags

3. tags: Array mit 15-20 Keywords:
   - Serien-Tags: "${input.seriesTitle}"
   - Genre/Format-Tags: "Hörbuch", "Kinderserie", etc.
   - Allgemeine Tags für Entdeckbarkeit
   WICHTIG: Alle Tags zusammen dürfen max 500 Zeichen haben (YouTube-Limit).

4. videoFilename: Playlist-Slug für interne Referenz
   Format: "${input.seriesTitle.toLowerCase().replace(/\s+/g, '-')}-playlist"

TUBEBUDDY SEO-REGELN (PFLICHT - alle 5 müssen erfüllt sein!):
- Tags im Titel: Mindestens 2-3 deiner Tags MÜSSEN als Wörter im Titel vorkommen.
- Tags in Beschreibung: Mindestens 5 deiner Tags MÜSSEN in der Beschreibung vorkommen (natürlich eingebaut).
- Tags in Titel UND Beschreibung: Es müssen Tags geben, die in BEIDEN vorkommen.
- Tag-Zeichen: Alle Tags zusammen max 500 Zeichen (YouTube-Limit).
- Titel-Wörter in Beschreibung: Die wichtigsten Wörter aus dem Titel MÜSSEN auch in der Beschreibung vorkommen.

Antworte NUR mit dem JSON-Objekt:
{
  "title": "...",
  "description": "...",
  "tags": ["...", "..."],
  "videoFilename": "..."
}`;
    }

    return `Create SEO metadata for this YouTube playlist (series):

SERIES INFORMATION:
- Series Name: ${input.seriesTitle}
${input.seriesDescription ? `- Description: ${input.seriesDescription}` : ''}
${input.genre ? `- Genre: ${input.genre}` : ''}
${input.setting ? `- Setting: ${input.setting}` : ''}
${input.audience ? `- Audience: ${input.audience}` : ''}
${input.bookType ? `- Book Type: ${input.bookType}` : ''}
${input.mainPlot ? `- Main Plot: ${input.mainPlot}` : ''}
- Episode Count: ${input.episodeCount}
${episodes ? `\nEPISODES:\n${episodes}` : ''}

REQUIREMENTS:
1. title: Max 100 characters. Series name + short description.
   Example: "Bibo Adventures - Exciting Animal Stories for Kids 🐻"

2. description: Max 1000 characters. Structure:
   - Line 1-2: What is the series? What is it about?
   - Line 3: "📚 ${input.episodeCount} episodes full of adventure!"
   - Line 4: Call-to-action: "Subscribe for new episodes!"
   - Line 5+: Brief episode overview (optional)
   - End: Hashtags

3. tags: Array with 15-20 keywords:
   - Series tags: "${input.seriesTitle}"
   - Genre/format tags: "Audiobook", "Kids Series", etc.
   - General tags for discoverability
   IMPORTANT: All tags combined must be max 500 characters (YouTube limit).

4. videoFilename: Playlist slug for internal reference
   Format: "${input.seriesTitle.toLowerCase().replace(/\s+/g, '-')}-playlist"

TUBEBUDDY SEO RULES (MANDATORY - all 5 must be fulfilled!):
- Tags in Title: At least 2-3 of your tags MUST appear as words in the title.
- Tags in Description: At least 5 of your tags MUST appear in the description (naturally integrated).
- Tags in Title AND Description: Some tags must appear in BOTH title and description.
- Tag Characters: All tags combined max 500 characters (YouTube limit).
- Title Words in Description: The most important words from the title MUST also appear in the description.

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
  ): GenerateSeriesSeoResult {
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

      const seo: SeoMetadata = {
        title: parsed.title.slice(0, 100),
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
      logger.error('Failed to parse series SEO metadata — will retry if configured', {
        context: this.constructor.name,
        metadata: { error: errorMsg },
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Series SEO metadata generation failed to parse LLM response: ${errorMsg}`;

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

export const generateSeriesSeoUseCase = new GenerateSeriesSeoUseCase();
