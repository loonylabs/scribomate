/**
 * GenerateBookSeoUseCase
 *
 * Generates SEO metadata for book video publishing (YouTube, social media).
 * Uses the YouTube hybrid formula: hook first, series last.
 *
 * Output:
 * - title: SEO-optimized title (max 100 chars)
 * - description: YouTube-optimized description (max 5000 chars)
 * - tags: SEO keywords for discoverability
 * - videoFilename: Suggested filename for upload
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SeoMetadata } from '@/types/series.types';

export interface BookSeoInput {
  bookTitle: string;
  genre?: string;
  setting?: string;
  plot?: string;
  audience?: string;
  bookType?: string;
  /** Story premise / overall description (from concept or plot) */
  storyPremise?: string;
  /** Main characters with brief descriptions */
  characters?: string[];
  /** Key plot moments for description generation */
  keyMoments?: string[];
  /** Section/chapter titles and summaries/outlines for context */
  sections?: Array<{ title: string; summary?: string }>;
  /**
   * Optional series context for YouTube Hybrid title suffix.
   * When provided, the title MUST end with "| SeriesName #EpisodeNumber"
   */
  seriesContext?: {
    seriesTitle: string;
    episodeNumber: number;
    /** Previous episodes for additional context */
    previousEpisodes?: Array<{ number: number; title: string; summary?: string }>;
  };
  /** Channel name for brand SEO (included in tags + description) */
  channelName?: string;
  /** Target age group (e.g. "4-6") — included in title, description, and tags */
  targetAgeGroup?: string;
  /**
   * Optional static footer text appended verbatim to the generated description.
   * NOT sent to the LLM — used after generation to reserve budget and append deterministically.
   */
  footerText?: string;
  /**
   * User-picked keywords from PlotFormDialog, enriched with opportunity
   * scores from `seo_keyword_signals`. Injected as MANDATORY ("PFLICHT")
   * keywords. Empty list = no enrichment block (pre-keyword-research behaviour).
   */
  mandatoryKeywords?: Array<{ keyword: string; score: number }>;
  /**
   * Data-driven keywords from `seo_keyword_signals`.
   * Passed to the LLM as "bevorzugt, aber nicht Pflicht" ("preferred, but not mandatory") — helps it
   * prefer market-validated terms over hallucinated ones.
   */
  suggestedKeywords?: Array<{ keyword: string; score: number }>;
}

export interface GenerateBookSeoRequest extends BaseEntityCreatorRequest {
  prompt: BookSeoInput;
  bookLanguage?: Locale;
}

export interface GenerateBookSeoResult extends BaseAIResult {
  generatedContent: string;
  seo: SeoMetadata;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class GenerateBookSeoUseCase extends EntityCreatorBaseUseCase<
  GenerateBookSeoRequest,
  GenerateBookSeoResult
> {
  readonly useCase: UseCase = 'generate-book-seo-metadata';

  protected override getUseCaseRetries(): number { return 2; }
  protected override getUseCaseRetryTier(): SimpleTier { return 'premium'; }

  protected getEntityName(): string {
    return 'book-seo-metadata';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? `Du bist ein SEO-Experte für YouTube und Social Media Content.
Du erstellst optimierte Metadaten für Hörbuch/Story-Videos nach dem YouTube Hybrid-Modell:
- Titel: Hook/Spannendes zuerst (was passiert), dann Kontext
- Beschreibung: Fesselnder Teaser, Keywords natürlich eingebaut
- Tags: Mix aus spezifischen und breiten Suchbegriffen
- Dateiname: URL-freundlich, mit Keywords

Antworte IMMER als JSON-Objekt.`
      : `You are an SEO expert for YouTube and social media content.
You create optimized metadata for audiobook/story videos using the YouTube Hybrid model:
- Title: Hook first (what happens), then context
- Description: Engaging teaser with naturally integrated keywords
- Tags: Mix of specific and broad search terms
- Filename: URL-friendly with keywords

ALWAYS respond as a JSON object.`;
  }

  /**
   * Override getSystemMessage since there's no prompt template for this entity.
   */
  protected override getSystemMessage(_request?: GenerateBookSeoRequest): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  /**
   * Build the data-driven keyword enrichment block.
   *
   * Returns an empty string when no user keywords AND no suggested
   * keywords are supplied — this preserves the pre-keyword-research prompt
   * exactly for legacy books or books without keyword research data.
   */
  private buildEnrichmentBlock(input: BookSeoInput, locale: Locale): string {
    const hasMandatory = !!input.mandatoryKeywords?.length;
    const hasSuggested = !!input.suggestedKeywords?.length;
    if (!hasMandatory && !hasSuggested) return '';

    const mandatoryLines =
      (input.mandatoryKeywords ?? [])
        .map((kw) => kw.score > 0 ? `- "${kw.keyword}" (Score: ${kw.score}/100)` : `- "${kw.keyword}"`)
        .join('\n');
    const suggestedLines =
      (input.suggestedKeywords ?? [])
        .slice(0, 15)
        .map((s) => `- "${s.keyword}" (Score: ${s.score}/100)`)
        .join('\n');

    if (locale === 'de') {
      const mandatoryBlock = hasMandatory
        ? `FOKUS-KEYWORDS (vom User gewählt — Kernbegriffe MÜSSEN erscheinen, korrekt gebeugt):\n${mandatoryLines}\n\nTITEL-REGEL: Wähle GENAU EINES dieser Keywords als inhaltliche Basis für den Titel — das, das thematisch am besten zum Buch passt. Die Kernbegriffe der restlichen Keywords kommen in Tags und Beschreibung.\n`
        : '';
      const suggestedBlock = hasSuggested
        ? `BEVORZUGTE KEYWORDS aus Marktforschung (hohe Ranking-Chance — in Tags/Description nutzen wenn thematisch passend):\n${suggestedLines}\n`
        : '';
      return `
═══════════════════════════════════════════════════════════════
DATEN-BASIERTE KEYWORDS (aus Marktforschung — NICHT erfunden!)
═══════════════════════════════════════════════════════════════
${mandatoryBlock}${suggestedBlock}
⚠️ GRAMMATIK-PFLICHT: Keywords sind rohe Suchanfragen — NIEMALS wörtlich übernehmen!
Flektiere die Kernbegriffe korrekt auf Deutsch:
  "kindergeschichte katze" → "Katzen-Kindergeschichte" / "Kindergeschichte mit einer Katze" / "Katzengeschichte für Kinder"
  "gute nacht geschichte kind" → "Gute-Nacht-Geschichte für Kinder" / "eine beruhigende Gute-Nacht-Geschichte"
  "hörspiel katze kinder" → "Kinder-Hörspiel mit einer Katze" / "das Katzen-Hörspiel für Kinder"
Keywords in Tags bleiben als Suchanfragen-Strings erhalten — nur in Titel und Fließtext muss korrekte Grammatik gelten.
Eigene Tags sind nur erlaubt für Long-Tail-Varianten die die obigen Keywords ergänzen.
`;
    }

    const mandatoryBlockEn = hasMandatory
      ? `FOCUS KEYWORDS (user-selected — core concepts MUST appear, correctly integrated):\n${mandatoryLines}\n\nTITLE RULE: Pick EXACTLY ONE of these as the thematic basis for the title — the one that fits the book best. Core concepts from the remaining keywords go into tags and description.\n`
      : '';
    const suggestedBlockEn = hasSuggested
      ? `PREFERRED KEYWORDS from market research (strong ranking potential — use in tags/description where thematically relevant):\n${suggestedLines}\n`
      : '';
    return `
═══════════════════════════════════════════════════════════════
DATA-DRIVEN KEYWORDS (from real market research — NOT invented!)
═══════════════════════════════════════════════════════════════
${mandatoryBlockEn}${suggestedBlockEn}
⚠️ GRAMMAR RULE: Keywords are raw search queries — NEVER copy them verbatim into prose!
Integrate the core concepts naturally into correct English:
  "children story cat" → "a children's story about a cat" / "cat story for children"
  "bedtime story kids" → "a bedtime story for kids" / "soothing bedtime stories"
Keywords in tags stay as search-query strings — only title and prose text require correct grammar.
Invent your own only for long-tail variants that complement the list above.
`;
  }

  protected formatUserMessage(input: BookSeoInput): string {
    const locale = this._currentLocale;
    const enrichmentBlock = this.buildEnrichmentBlock(input, locale);
    const sections = input.sections
      ?.map((s, i) => `${i + 1}. ${s.title}${s.summary ? `: ${s.summary}` : ''}`)
      .join('\n') || '';

    const hasSeries = !!input.seriesContext;
    const seriesTitle = input.seriesContext?.seriesTitle || '';
    const episodeNumber = input.seriesContext?.episodeNumber || 0;
    const previousEps = input.seriesContext?.previousEpisodes
      ?.map((ep) => `  - #${ep.number}: ${ep.title}${ep.summary ? ` (${ep.summary})` : ''}`)
      .join('\n') || '';

    // Build optional content blocks (shared between DE/EN)
    const keyMomentsStr = input.keyMoments?.length
      ? input.keyMoments.map((m) => `- ${m}`).join('\n')
      : '';
    const charactersStr = input.characters?.length
      ? input.characters.map((c) => `- ${c}`).join('\n')
      : '';

    // Build book info lines, filtering out empty values to avoid blank lines
    const buildBookInfoLines = (labels: Record<string, string | undefined>): string =>
      Object.entries(labels)
        .filter(([, value]) => value)
        .map(([label, value]) => `- ${label}: ${value}`)
        .join('\n');

    // Description budget: 2000-2500 chars is the LLM target.
    // Footer text is appended AFTER generation, so we reduce the budget
    // so the total (description + footer) stays within the 5000 hard cap.
    // Use the trimmed length to match what createResult() actually appends.
    const trimmedFooter = input.footerText?.trim() ?? '';
    const footerLength = trimmedFooter ? trimmedFooter.length + 2 /* "\n\n" separator */ : 0;
    const descMinTarget = 2000;
    const descMaxTarget = Math.max(descMinTarget + 100, 2500 - footerLength);

    // Age group block only — channelName is intentionally NOT in BUCH-INFORMATIONEN
    // to prevent the LLM from putting it in the title. It only appears in the
    // description instruction below (channelDescInstruction / channelDescInstructionEn).
    const ageGroupBlock = input.targetAgeGroup
      ? locale === 'de'
        ? `\nZIELGRUPPE ALTER: ${input.targetAgeGroup} Jahre`
        : `\nTARGET AGE: ${input.targetAgeGroup} years`
      : '';

    if (locale === 'de') {
      // Series-specific title requirements
      const titleRequirement = hasSeries
        ? `1. title: Max 100 Zeichen. YouTube Hybrid-Formel - EXAKT dieses Format:
   "[Hook/Was passiert]: [Kurzer Kontext] | ${seriesTitle} #${episodeNumber}"

   WICHTIG: Der Suffix "| ${seriesTitle} #${episodeNumber}" ist PFLICHT!

   Beispiel: "Das Monster erwacht: Ein gefährlicher Traum | ${seriesTitle} #${episodeNumber}"
   NICHT: "Das Monster erwacht: Ein gefährlicher Traum" (FALSCH - Suffix fehlt!)`
        : `1. title: Max 100 Zeichen. Hook/spannender Moment zuerst, dann Kontext.
   Beispiel: "Der Bär lernt zaubern: Eine magische Waldgeschichte 🐻"`;

      const seriesSection = hasSeries
        ? `\nSERIEN-KONTEXT:
- Serienname: ${seriesTitle}
- Episode: #${episodeNumber}
${previousEps ? `\nVORHERIGE EPISODEN:\n${previousEps}` : ''}`
        : '';

      const descriptionNote = hasSeries
        ? `\n   - Zeile 3: "📺 Alle Episoden: [Playlist-Platzhalter]"`
        : '';

      const filenameExample = hasSeries
        ? `   Format: "${seriesTitle.toLowerCase().replace(/\s+/g, '-')}-ep${String(episodeNumber).padStart(2, '0')}-[kurzer-titel].mp4"`
        : `   Beispiel: "der-baer-lernt-zaubern-hoerbuch.mp4"`;

      const bookInfoLines = buildBookInfoLines({
        'Titel': input.bookTitle,
        'Genre': input.genre,
        'Setting': input.setting,
        'Handlung': input.plot,
        'Zielgruppe': input.audience,
        'Buchtyp': input.bookType,
      });

      const storyBlock = input.storyPremise
        ? `\nSTORY-INHALT:\n${input.storyPremise}`
        : '';

      const charactersBlock = charactersStr
        ? `\nCHARAKTERE:\n${charactersStr}`
        : '';

      const keyMomentsBlock = keyMomentsStr
        ? `\nSCHLÜSSELMOMENTE:\n${keyMomentsStr}`
        : '';

      // Channel + age group tag instructions (DE)
      const channelTagInstruction = input.channelName
        ? `\n   - Kanal-Tag: "${input.channelName}" als Tag aufnehmen.`
        : '';
      const ageTagInstruction = input.targetAgeGroup
        ? `\n   - Altersgruppe-Tags: "ab ${input.targetAgeGroup} Jahre", "Kinder ${input.targetAgeGroup}" als Tags aufnehmen.`
        : '';
      const ageDescInstruction = input.targetAgeGroup
        ? `\n   - Altersgruppe "${input.targetAgeGroup} Jahre" in Beschreibung natürlich einbauen.`
        : '';
      const channelDescInstruction = input.channelName
        ? `\n   - Kanalname "${input.channelName}" als Branding-Zeile NUR in der Beschreibung einbauen (z.B. "Von ${input.channelName}") — NICHT im Titel.`
        : '';
      const ageTitleInstruction = input.targetAgeGroup
        ? `\n   - Altersgruppe als Qualifier im Titel einbauen (z.B. "für Kinder ab ${input.targetAgeGroup}").`
        : '';

      return `Erstelle SEO-Metadaten für dieses Buch/Hörbuch-Video. Ziel: maximaler TubeBuddy SEO-Score auf YouTube.

BUCH-INFORMATIONEN:
${bookInfoLines}${ageGroupBlock}${storyBlock}${charactersBlock}${keyMomentsBlock}
${sections ? `\nKAPITEL:\n${sections}` : ''}${seriesSection}

ANFORDERUNGEN:
${titleRequirement}${ageTitleInstruction}

2. description: ${descMinTarget}-${descMaxTarget} Zeichen (ZIEL: mindestens ${descMinTarget}, maximal ${descMaxTarget}).
   Struktur (WICHTIG - diese Reihenfolge!):
   - Absatz 1 (die ersten ~150 Zeichen sind "above the fold" auf YouTube): Packender Teaser, macht neugierig.
   - Absatz 2: Ausführliche Beschreibung der Story - was passiert, wer ist dabei, warum lohnt sich das Zuschauen.
   - Absatz 3: Zielgruppe, Stimmung, ideale Situation zum Anhören (z.B. "perfekt zum Einschlafen").
   - Absatz 4: 5-8 Hashtags mit den wichtigsten Keywords.
   QUALITÄT über Quantität: Jeder Satz muss echten Mehrwert haben. KEIN Filler, KEIN Wiederholen der Tags als Liste.${descriptionNote}${ageDescInstruction}${channelDescInstruction}

3. shortDescription: Max 155 Zeichen. Prägnante Meta-Beschreibung für Google/CMS-Seiten.
   Enthält: Was passiert, Kernthema, 1-2 relevante Keywords. KEIN HTML, keine Hashtags.
   Beispiel: "Ein kleiner Bär entdeckt seine Zauberkräfte im Wald – ein magisches Hörbuch für Kinder ab 4 Jahren."

4. tags: Array mit 15-20 Keywords (Mix aus spezifisch und breit).${hasSeries ? `
   - Serien-Tags: "${seriesTitle}", "Episode ${episodeNumber}"` : ''}${channelTagInstruction}${ageTagInstruction}
   Beispiel: ["Hörbuch Kinder", "Gute Nacht Geschichte", "Bär Geschichte", ...]
   KRITISCH: Die Tags müssen zusammen 450-500 Zeichen ausnutzen (Ziel: 480). Kürzer ist VERSCHENKT. Max 500 (YouTube-Limit).

5. videoFilename: URL-freundlich, lowercase, mit Bindestrichen.
${filenameExample}
${enrichmentBlock}
═══════════════════════════════════════════════════════════════
TUBEBUDDY SEO-REGELN (HART — dein Output wird daran gemessen!)
═══════════════════════════════════════════════════════════════
A) Tags im Titel: Mindestens 3 deiner Tags MÜSSEN als Wörter/Phrasen im Titel vorkommen.
B) Tags in Beschreibung: Mindestens 6 deiner Tags MÜSSEN in der Beschreibung vorkommen — als grammatikalisch korrekter Fließtext, NICHT als rohe Suchanfragen-Phrase. "Hörspiel Katze Kinder" wird z.B. zu "Katzen-Hörspiel für Kinder" oder "ein Hörspiel mit Katze für Kinder".
C) Tags in Titel UND Beschreibung (shared): Mindestens 3 Tags MÜSSEN sowohl im Titel als auch in der Beschreibung vorkommen — jeweils grammatikalisch korrekt eingebettet.
D) Tag-Zeichen: Alle Tags zusammen 450-500 Zeichen (so nah an 500 wie möglich).
E) Titel-Wörter in Beschreibung: JEDES bedeutungstragende Wort aus dem Titel MUSS in der Beschreibung erscheinen (Artikel, Füllwörter und reine Satzzeichen ausgenommen). Bei einem 11-Wörter-Titel heißt das: alle 11 Hauptwörter müssen in der Description auftauchen.

═══════════════════════════════════════════════════════════════
SELF-CHECK (PFLICHT vor der finalen Antwort)
═══════════════════════════════════════════════════════════════
Bevor du antwortest, zähle KONKRET durch:
1. Welche Tags kommen im Titel vor? → mindestens 3? Wenn nicht, Tags oder Titel anpassen.
2. Welche Tags kommen in der Description vor? → mindestens 6? Wenn nicht, Kernbegriffe grammatikalisch korrekt in den Fließtext einbauen. NIEMALS den rohen Tag-String kopieren: "Hörspiel Katze Kinder" → "Katzen-Hörspiel für Kinder", "Hörbuch Katzen" → "Katzen-Hörbuch".
3. Welche Tags kommen in BEIDEN vor? → mindestens 3? Wenn nicht, 1-2 Description-Sätze umformulieren.
4. Wie viele Zeichen haben deine Tags zusammen? → wenn unter 450, füge weitere spezifische Long-Tail-Tags hinzu.
5. Liste ALLE bedeutungstragenden Wörter aus dem Titel auf. Prüfe jedes einzelne, ob es in der Description steht. Wenn auch nur EINES fehlt, baue es natürlich ein.
6. Ist die Description zwischen ${descMinTarget} und ${descMaxTarget} Zeichen? (nicht kürzer, nicht länger)

Erst wenn alle 6 Punkte erfüllt sind, gib die Antwort aus.

Antworte NUR mit dem JSON-Objekt (kein Markdown, kein zusätzlicher Text):
{
  "title": "...",
  "description": "...",
  "shortDescription": "...",
  "tags": ["...", "..."],
  "videoFilename": "..."
}`;
    }

    // English version
    const titleRequirementEn = hasSeries
      ? `1. title: Max 100 characters. YouTube Hybrid formula - EXACTLY this format:
   "[Hook/What happens]: [Short context] | ${seriesTitle} #${episodeNumber}"

   IMPORTANT: The suffix "| ${seriesTitle} #${episodeNumber}" is MANDATORY!

   Example: "The Monster Awakens: A Dangerous Dream | ${seriesTitle} #${episodeNumber}"
   NOT: "The Monster Awakens: A Dangerous Dream" (WRONG - suffix missing!)`
      : `1. title: Max 100 characters. Hook/exciting moment first, then context.
   Example: "The Bear Learns Magic: A Magical Forest Story 🐻"`;

    const seriesSectionEn = hasSeries
      ? `\nSERIES CONTEXT:
- Series Name: ${seriesTitle}
- Episode: #${episodeNumber}
${previousEps ? `\nPREVIOUS EPISODES:\n${previousEps}` : ''}`
      : '';

    const descriptionNoteEn = hasSeries
      ? `\n   - Line 3: "📺 All episodes: [Playlist placeholder]"`
      : '';

    const filenameExampleEn = hasSeries
      ? `   Format: "${seriesTitle.toLowerCase().replace(/\s+/g, '-')}-ep${String(episodeNumber).padStart(2, '0')}-[short-title].mp4"`
      : `   Example: "the-bear-learns-magic-audiobook.mp4"`;

    const bookInfoLinesEn = buildBookInfoLines({
      'Title': input.bookTitle,
      'Genre': input.genre,
      'Setting': input.setting,
      'Plot': input.plot,
      'Audience': input.audience,
      'Book Type': input.bookType,
    });

    const storyBlockEn = input.storyPremise
      ? `\nSTORY CONTENT:\n${input.storyPremise}`
      : '';

    const charactersBlockEn = charactersStr
      ? `\nCHARACTERS:\n${charactersStr}`
      : '';

    const keyMomentsBlockEn = keyMomentsStr
      ? `\nKEY MOMENTS:\n${keyMomentsStr}`
      : '';

    // Channel + age group tag instructions (EN)
    const channelTagInstructionEn = input.channelName
      ? `\n   - Channel tag: Include "${input.channelName}" as a tag.`
      : '';
    const ageTagInstructionEn = input.targetAgeGroup
      ? `\n   - Age group tags: Include "ages ${input.targetAgeGroup}", "kids ${input.targetAgeGroup}" as tags.`
      : '';
    const ageDescInstructionEn = input.targetAgeGroup
      ? `\n   - Naturally mention age group "${input.targetAgeGroup} years" in description.`
      : '';
    const channelDescInstructionEn = input.channelName
      ? `\n   - Include channel name "${input.channelName}" as branding line in the description ONLY (e.g. "By ${input.channelName}") — NOT in the title.`
      : '';
    const ageTitleInstructionEn = input.targetAgeGroup
      ? `\n   - Include age qualifier in title (e.g. "for kids ages ${input.targetAgeGroup}").`
      : '';

    return `Create SEO metadata for this book/audiobook video. Goal: maximum TubeBuddy SEO score on YouTube.

BOOK INFORMATION:
${bookInfoLinesEn}${ageGroupBlock}${storyBlockEn}${charactersBlockEn}${keyMomentsBlockEn}
${sections ? `\nCHAPTERS:\n${sections}` : ''}${seriesSectionEn}

REQUIREMENTS:
${titleRequirementEn}${ageTitleInstructionEn}

2. description: ${descMinTarget}-${descMaxTarget} characters (TARGET: at least ${descMinTarget}, maximum ${descMaxTarget}).
   Structure (IMPORTANT — this order!):
   - Paragraph 1 (first ~150 chars are "above the fold" on YouTube): Gripping teaser that creates curiosity.
   - Paragraph 2: Detailed description of the story — what happens, who's in it, why it's worth watching.
   - Paragraph 3: Target audience, mood, ideal listening situation (e.g., "perfect for falling asleep").
   - Paragraph 4: 5-8 hashtags with the most important keywords.
   QUALITY over quantity: Every sentence must add real value. NO filler, NO tag-listing as a wall of text.${descriptionNoteEn}${ageDescInstructionEn}${channelDescInstructionEn}

3. shortDescription: Max 155 characters. Concise meta description for Google/CMS pages.
   Include: What happens, core theme, 1-2 relevant keywords. NO HTML, no hashtags.
   Example: "A little bear discovers his magical powers in the forest – a magical audiobook for kids ages 4+."

4. tags: Array with 15-20 keywords (mix of specific and broad).${hasSeries ? `
   - Series tags: "${seriesTitle}", "Episode ${episodeNumber}"` : ''}${channelTagInstructionEn}${ageTagInstructionEn}
   Example: ["Kids Audiobook", "Bedtime Story", "Bear Story", ...]
   CRITICAL: Tags combined must fill 450-500 characters (target: 480). Shorter = wasted. Max 500 (YouTube limit).

5. videoFilename: URL-friendly, lowercase, with hyphens.
${filenameExampleEn}
${enrichmentBlock}
═══════════════════════════════════════════════════════════════
TUBEBUDDY SEO RULES (HARD — your output is measured against these!)
═══════════════════════════════════════════════════════════════
A) Tags in Title: At least 3 of your tags MUST appear as words/phrases in the title.
B) Tags in Description: At least 6 of your tags MUST appear in the description — as grammatically correct prose, NOT as raw search-query phrases. E.g. "children story cat" becomes "a children's story about a cat".
C) Tags in Title AND Description (shared): At least 3 tags MUST appear in BOTH title and description — each grammatically integrated.
D) Tag Characters: All tags combined 450-500 characters (as close to 500 as possible).
E) Title Words in Description: EVERY content-bearing word from the title MUST appear in the description (articles, filler words, and pure punctuation excluded). For an 11-word title that means: all 11 content words must appear in the description.

═══════════════════════════════════════════════════════════════
SELF-CHECK (MANDATORY before final answer)
═══════════════════════════════════════════════════════════════
Before you answer, count CONCRETELY:
1. Which tags appear in the title? → at least 3? If not, adjust tags or title.
2. Which tags appear in the description? → at least 6? If not, weave the core concepts into the prose grammatically — NEVER copy the raw tag string: "cat bedtime story" → "a bedtime story about a cat".
3. Which tags appear in BOTH? → at least 3? If not, rephrase 1-2 description sentences.
4. How many characters do your tags total? → if under 450, add more specific long-tail tags.
5. List EVERY content-bearing word from the title. Check each one whether it appears in the description. If even ONE is missing, weave it in naturally.
6. Is the description between ${descMinTarget} and ${descMaxTarget} characters? (not shorter, not longer)

Only when all 6 points pass, output the answer.

Respond ONLY with the JSON object (no markdown, no extra text):
{
  "title": "...",
  "description": "...",
  "shortDescription": "...",
  "tags": ["...", "..."],
  "videoFilename": "..."
}`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateBookSeoResult {
    try {
      // Clean potential markdown code blocks
      const cleanContent = content
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

      const parsed = JSON.parse(cleanContent) as {
        title: string;
        description: string;
        shortDescription?: string;
        tags: string[];
        videoFilename: string;
      };

      // Validate required fields
      if (!parsed.title || !parsed.description || !parsed.tags || !parsed.videoFilename) {
        throw new Error('Missing required SEO fields');
      }

      // Extract seriesContext from current request for suffix validation
      const input = this.currentRequest?.prompt as BookSeoInput | undefined;
      let finalTitle = parsed.title;

      // Ensure title has the series suffix (YouTube hybrid formula) if series context is provided
      if (input?.seriesContext?.seriesTitle && input?.seriesContext?.episodeNumber) {
        const { seriesTitle, episodeNumber } = input.seriesContext;
        const expectedSuffix = `| ${seriesTitle} #${episodeNumber}`;

        // Check if suffix is missing
        if (!finalTitle.includes(expectedSuffix) && !finalTitle.includes(`#${episodeNumber}`)) {
          // Append suffix if missing, but respect max length
          const suffixToAppend = ` | ${seriesTitle} #${episodeNumber}`;
          const maxTitleLength = 100 - suffixToAppend.length;
          const baseTitle = finalTitle.slice(0, maxTitleLength).trim();
          finalTitle = `${baseTitle}${suffixToAppend}`;

          logger.info('Appended missing series suffix to SEO title', {
            context: this.constructor.name,
            metadata: { originalTitle: parsed.title, finalTitle },
          });
        }
      }

      // Append static footer text (e.g., Scribomate backlink) if provided.
      // The prompt already reserved budget for this so the combined length stays under 5000.
      const footerText = input?.footerText?.trim();
      const rawDescription = parsed.description;
      const descriptionWithFooter = footerText
        ? `${rawDescription.trimEnd()}\n\n${footerText}`
        : rawDescription;

      const seo: SeoMetadata = {
        title: finalTitle.slice(0, 100),
        description: descriptionWithFooter.slice(0, 5000),
        shortDescription: parsed.shortDescription?.slice(0, 160) || undefined,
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
      logger.error('Failed to parse book SEO metadata — will retry if configured', {
        context: this.constructor.name,
        metadata: { error: errorMsg },
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Book SEO metadata generation failed to parse LLM response: ${errorMsg}`;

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

export const generateBookSeoUseCase = new GenerateBookSeoUseCase();
