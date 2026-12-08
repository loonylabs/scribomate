/**
 * GenerateBookTiktokUseCase
 *
 * Generates compact TikTok metadata for cross-posting an audiobook video:
 *  - overlayHook    Short text rendered inside the video (Videountertitel 1)
 *  - overlayCta     Short CTA rendered inside the video (Videountertitel 2)
 *  - caption        ~100-char description shown UNDER the video on TikTok
 *  - hashtags       3-5 hashtags (per 2026 algorithm guidance)
 *
 * The output object is flat (`SocialOverlayMetadata`); the route layer
 * persists it into `cnt_books.book_data.book.seo.tiktok`.
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SocialOverlayMetadata } from '@/types/series.types';
import { buildSocialContextBlock, type SocialSeoInput } from './social-context.builder';

export interface BookTiktokInput extends SocialSeoInput {
  /**
   * Optional fully-qualified brand URL shown verbatim in the CTA overlay
   * (e.g. "scribomate.ai"). The link won't be clickable in the TikTok caption,
   * but rendering the domain on the video itself makes it readable.
   * Falls back to "scribomate.ai" if not provided.
   */
  appUrl?: string;
}

export interface GenerateBookTiktokRequest extends BaseEntityCreatorRequest {
  prompt: BookTiktokInput;
  bookLanguage?: Locale;
}

export interface GenerateBookTiktokResult extends BaseAIResult {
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

export class GenerateBookTiktokUseCase extends EntityCreatorBaseUseCase<
  GenerateBookTiktokRequest,
  GenerateBookTiktokResult
> {
  readonly useCase: UseCase = 'generate-book-seo-tiktok';

  protected override getUseCaseRetries(): number { return 1; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'allround'; }

  protected getEntityName(): string {
    return 'book-seo-tiktok';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? `Du erstellst kompakte TikTok-Metadaten für Kinder-Hörspiel-Videos.
Stil: kurz, einladend, hooky. Keine YouTube-Hybrid-Formel, keine Tag-Wall.
Antworte IMMER als JSON-Objekt.`
      : `You create compact TikTok metadata for children's audiobook videos.
Style: short, inviting, hooky. No YouTube-hybrid formula, no tag wall.
ALWAYS respond as a JSON object.`;
  }

  protected override getSystemMessage(): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected formatUserMessage(input: BookTiktokInput): string {
    const locale = this._currentLocale;
    const ctx = buildSocialContextBlock(input, locale);
    const appUrl = (input.appUrl ?? 'scribomate.ai').replace(/^https?:\/\//, '');

    if (locale === 'de') {
      return `Erstelle TikTok-Metadaten für dieses Hörspiel-Video. Output: kompaktes JSON.

${ctx}

ANFORDERUNGEN:
1. overlayHook: Max ${HOOK_MAX} Zeichen. Ein Hook-Satz, der als Texteinblendung IM VIDEO erscheint. Plakativ, emoji-friendly, mit subtilem Story-Bezug (z.B. Hauptcharakter oder Genre erwähnen, aber Marketing-Style). Beispiel: "Das neue Lieblings-Hörspiel für Unterwegs oder zum Einschlafen 🌙🎧"
2. overlayCta: Max ${CTA_MAX} Zeichen. Wird als zweiter Texteinblender IM VIDEO gerendert und enthält die Domain ${appUrl}. Beispiel: "ganzes Hörspiel auf ${appUrl}"
3. caption: Max ${CAPTION_MAX} Zeichen. Beschreibung UNTER dem Video. Hooky erste Zeile (die ersten ~125 Zeichen sind "above the fold"). Subtiler Story-Bezug. KEIN Hashtag-Block in der Caption.
4. hashtags: Array mit ${HASHTAGS_MIN}-${HASHTAGS_MAX} Hashtags (offizielle TikTok-Empfehlung 2026). Mix: 2 broad (z.B. #hörspielkinder #gutenachtgeschichte), 1-3 niche (passend zu Story/Charakter). Lokal: deutschsprachige Hashtags. Jeder Hashtag mit # vorangestellt, ohne Leerzeichen.

WICHTIG:
- KEINE Marketing-Phrasen wie "jetzt streamen", "must-watch" — der Stil ist warm und kindgerecht.
- Wenn ein bekannter Hauptcharakter im Buch existiert (siehe CHARAKTERE), darf sein Name dezent in overlayHook oder caption auftauchen — nicht zwingend.
- KEINE Emojis im overlayCta (das ist eine reine Domain/CTA-Zeile).

Antworte NUR mit dem JSON-Objekt:
{
  "overlayHook": "...",
  "overlayCta": "...",
  "caption": "...",
  "hashtags": ["#...", "#..."]
}`;
    }

    return `Create TikTok metadata for this audiobook video. Output: compact JSON.

${ctx}

REQUIREMENTS:
1. overlayHook: Max ${HOOK_MAX} characters. A hook sentence rendered AS TEXT INSIDE THE VIDEO. Punchy, emoji-friendly, with subtle story reference. Example: "The new favourite audiobook for car rides or bedtime 🌙🎧"
2. overlayCta: Max ${CTA_MAX} characters. Rendered as a second on-video text and contains the domain ${appUrl}. Example: "full audiobook on ${appUrl}"
3. caption: Max ${CAPTION_MAX} characters. Description UNDER the video. Hooky first line (the first ~125 chars are "above the fold"). Subtle story reference. NO hashtag block inside the caption.
4. hashtags: Array of ${HASHTAGS_MIN}-${HASHTAGS_MAX} hashtags (official TikTok 2026 guidance). Mix: 2 broad (e.g. #bedtimestories #kidsbooks), 1-3 niche (matching story/character). Each hashtag prefixed with #, no spaces.

IMPORTANT:
- NO marketing phrases like "stream now", "must-watch" — the tone is warm and kid-friendly.
- If a recognisable main character exists (see CHARACTERS), its name MAY appear subtly in overlayHook or caption — not mandatory.
- NO emojis in overlayCta (it's a pure domain/CTA line).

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
  ): GenerateBookTiktokResult {
    try {
      const cleanContent = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const parsed = JSON.parse(cleanContent) as Partial<SocialOverlayMetadata>;

      if (!parsed.overlayHook || !parsed.overlayCta || !parsed.caption) {
        throw new Error('Missing required TikTok fields (overlayHook/overlayCta/caption)');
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
      logger.error('Failed to parse TikTok SEO metadata — will retry if configured', {
        context: this.constructor.name,
        metadata: { error: errorMsg },
      });
      this._lastParseError = `TikTok SEO metadata parse failed: ${errorMsg}`;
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

export const generateBookTiktokUseCase = new GenerateBookTiktokUseCase();
