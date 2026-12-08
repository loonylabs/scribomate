/**
 * GenerateBookInstagramUseCase
 *
 * Generates compact Instagram-Reel metadata for cross-posting an audiobook
 * video:
 *  - overlayHook    Short text rendered inside the video (Videountertitel 1)
 *  - overlayCta     Short CTA rendered inside the video referencing "Link in Bio"
 *  - caption        ~100-char description shown UNDER the video on Instagram
 *  - hashtags       3-5 hashtags (Instagram hard cap of 5 since Dec 2025)
 *
 * Output is flat (`SocialOverlayMetadata`); the route layer persists into
 * `cnt_books.book_data.book.seo.instagram`.
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SocialOverlayMetadata } from '@/types/series.types';
import { buildSocialContextBlock, type SocialSeoInput } from './social-context.builder';

export type BookInstagramInput = SocialSeoInput;

export interface GenerateBookInstagramRequest extends BaseEntityCreatorRequest {
  prompt: BookInstagramInput;
  bookLanguage?: Locale;
}

export interface GenerateBookInstagramResult extends BaseAIResult {
  generatedContent: string;
  seo: SocialOverlayMetadata;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

const HOOK_MAX = 80;
const CTA_MAX = 60;
const CAPTION_MAX = 150;
const HASHTAGS_MIN = 3;
const HASHTAGS_MAX = 5;

export class GenerateBookInstagramUseCase extends EntityCreatorBaseUseCase<
  GenerateBookInstagramRequest,
  GenerateBookInstagramResult
> {
  readonly useCase: UseCase = 'generate-book-seo-instagram';

  protected override getUseCaseRetries(): number { return 1; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  protected getEntityName(): string {
    return 'book-seo-instagram';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? `Du erstellst kompakte Instagram-Reel-Metadaten für Kinder-Hörspiel-Videos.
Stil: kurz, einladend, hooky. Keine YouTube-Hybrid-Formel, keine Tag-Wall.
Antworte IMMER als JSON-Objekt.`
      : `You create compact Instagram-Reel metadata for children's audiobook videos.
Style: short, inviting, hooky. No YouTube-hybrid formula, no tag wall.
ALWAYS respond as a JSON object.`;
  }

  protected override getSystemMessage(): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected formatUserMessage(input: BookInstagramInput): string {
    const locale = this._currentLocale;
    const ctx = buildSocialContextBlock(input, locale);

    if (locale === 'de') {
      return `Erstelle Instagram-Reel-Metadaten für dieses Hörspiel-Video. Output: kompaktes JSON.

${ctx}

ANFORDERUNGEN:
1. overlayHook: Max ${HOOK_MAX} Zeichen. Ein Hook-Satz, der als Texteinblendung IM VIDEO erscheint. Plakativ, emoji-friendly, mit subtilem Story-Bezug. Beispiel: "Das neue Lieblings-Hörspiel für Unterwegs 🎧"
2. overlayCta: Max ${CTA_MAX} Zeichen. Wird als zweiter Texteinblender IM VIDEO gerendert und verweist auf den Bio-Link (Instagram lässt keine klickbaren Links in der Caption zu). Beispiel: "Ganzes Hörspiel im Link in Bio"
3. caption: Max ${CAPTION_MAX} Zeichen. Beschreibung UNTER dem Video. Hooky erste Zeile (die ersten ~125 Zeichen sind "above the fold"). Subtiler Story-Bezug. KEIN Hashtag-Block in der Caption.
4. hashtags: Array mit ${HASHTAGS_MIN}-${HASHTAGS_MAX} Hashtags. Instagram hartes Limit von 5 seit Dezember 2025 — niemals mehr! Mix: 2 broad (z.B. #hörspielkinder #gutenachtgeschichte), 1-3 niche. Lokal: deutschsprachige Hashtags. Jeder Hashtag mit # vorangestellt, ohne Leerzeichen.

WICHTIG:
- KEINE Marketing-Phrasen wie "jetzt streamen", "must-watch" — der Stil ist warm und kindgerecht.
- Wenn ein bekannter Hauptcharakter existiert (siehe CHARAKTERE), darf sein Name dezent in overlayHook oder caption auftauchen — nicht zwingend.
- overlayCta soll niemals einen Domain-Namen enthalten (Instagram-Konvention: "Link in Bio" statt URL).
- KEINE Emojis im overlayCta.

Antworte NUR mit dem JSON-Objekt:
{
  "overlayHook": "...",
  "overlayCta": "...",
  "caption": "...",
  "hashtags": ["#...", "#..."]
}`;
    }

    return `Create Instagram-Reel metadata for this audiobook video. Output: compact JSON.

${ctx}

REQUIREMENTS:
1. overlayHook: Max ${HOOK_MAX} characters. A hook sentence rendered AS TEXT INSIDE THE VIDEO. Punchy, emoji-friendly, with subtle story reference. Example: "The new favourite audiobook for car rides 🎧"
2. overlayCta: Max ${CTA_MAX} characters. Rendered as a second on-video text and references the bio link (Instagram does not allow clickable links in captions). Example: "Full audiobook — link in bio"
3. caption: Max ${CAPTION_MAX} characters. Description UNDER the video. Hooky first line (the first ~125 chars are "above the fold"). Subtle story reference. NO hashtag block inside the caption.
4. hashtags: Array of ${HASHTAGS_MIN}-${HASHTAGS_MAX} hashtags. Instagram hard cap of 5 since December 2025 — never more! Mix: 2 broad (e.g. #bedtimestories #kidsbooks), 1-3 niche. Each hashtag prefixed with #, no spaces.

IMPORTANT:
- NO marketing phrases like "stream now", "must-watch" — the tone is warm and kid-friendly.
- If a recognisable main character exists (see CHARACTERS), its name MAY appear subtly in overlayHook or caption — not mandatory.
- overlayCta MUST NOT contain a domain name (Instagram convention: "link in bio" instead).
- NO emojis in overlayCta.

Respond ONLY with the JSON object:
{
  "overlayHook": "...",
  "overlayCta": "...",
  "caption": "...",
  "hashtags": ["#...", "#..."]
}`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateBookInstagramResult {
    try {
      const cleanContent = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const parsed = JSON.parse(cleanContent) as Partial<SocialOverlayMetadata>;

      if (!parsed.overlayHook || !parsed.overlayCta || !parsed.caption) {
        throw new Error('Missing required Instagram fields (overlayHook/overlayCta/caption)');
      }

      const hashtags = Array.isArray(parsed.hashtags)
        ? parsed.hashtags
            .map((h) => String(h).trim())
            .filter((h) => h.length > 0)
            .map((h) => (h.startsWith('#') ? h : `#${h}`))
            .slice(0, HASHTAGS_MAX)
        : undefined;

      const seo: SocialOverlayMetadata = {
        overlayHook: parsed.overlayHook.slice(0, HOOK_MAX),
        overlayCta: parsed.overlayCta.slice(0, CTA_MAX),
        caption: parsed.caption.slice(0, CAPTION_MAX),
        ...(hashtags && hashtags.length > 0 ? { hashtags } : {}),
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
      logger.error('Failed to parse Instagram SEO metadata — will retry if configured', {
        context: this.constructor.name,
        metadata: { error: errorMsg },
      });
      this._lastParseError = `Instagram SEO metadata parse failed: ${errorMsg}`;
      return {
        generatedContent: content,
        seo: {
          overlayHook: '',
          overlayCta: '',
          caption: '',
          generatedAt: new Date().toISOString(),
        },
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    }
  }
}

export const generateBookInstagramUseCase = new GenerateBookInstagramUseCase();
