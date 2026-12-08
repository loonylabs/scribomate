/**
 * Extract DNA Use Case (Phase 0 - Decomposition Entry)
 *
 * Handles two operations for Decomposition entry strategy:
 * 1. DNA Extraction: Analyze existing works and extract thematic tags
 * 2. Seed Generation: Synthesize selected tags into a seed concept
 *
 * Input: Work titles OR selected tags
 * Output: DNA tags OR seed idea text
 *
 * Supports multilingual output with DE/EN locales.
 * Supports bookType-specific guidance for age-appropriate suggestions.
 *
 * Ported from Express backend.
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import type { BookType } from '@/types/ScribomateBookData';

/* ========== BookType Constants ========== */

const BookTypeEnum = {
  ChildrensBook: 'childrens_book' as const,
  YoungAdult: 'young_adult' as const,
  Novel: 'novel' as const,
};

/* ========== BookType-Specific Guidance for DNA Extraction ========== */

const DNA_BOOK_TYPE_GUIDANCE_DE: Record<BookType, string> = {
  [BookTypeEnum.ChildrensBook]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH (6-12 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PRIORISIERE DIESE DNA-ELEMENTE:
- Kindgerechte Themen: Freundschaft, Mut, Familie, Abenteuer, Fantasie
- Positive Archetypen: Heldenreise, magische Helfer, tierische Begleiter
- Spielerische Settings: Fantasiewelten, magische Schulen, verzauberte Wälder
- Emotionale Töne: Hoffnungsvoll, wundervoll, humorvoll, warm

REDUZIERE ODER IGNORIERE:
- Düstere, gewalttätige oder angsteinflößende Elemente
- Komplexe moralische Ambiguität
- Romantische Beziehungen
- Dystopische oder hoffnungslose Szenarien
`,

  [BookTypeEnum.YoungAdult]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: JUGENDBUCH (12-18 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PRIORISIERE DIESE DNA-ELEMENTE:
- Coming-of-Age Themen: Identität, Selbstfindung, erster Liebeskummer
- Jugendgerechte Konflikte: Rebellion, Gerechtigkeit, Außenseiter
- Dynamische Archetypen: Underdog, Auserwählte, Freundesgruppe
- Emotionale Töne: Authentisch, intensiv, hoffnungsvoll trotz Konflikten

REDUZIERE ODER IGNORIERE:
- Explizit gewalttätige oder sexuelle Elemente
- Übermäßig nihilistische oder hoffnungslose Themen
- Zu kindliche Elemente (magische Tiere, einfache Märchen)
`,

  [BookTypeEnum.Novel]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: ROMAN (Erwachsene)
═══════════════════════════════════════════════════════════════════════════════

VOLLE KREATIVE FREIHEIT BEI DNA-EXTRAKTION:
- Alle Themen erlaubt: Moralische Ambiguität, düstere Szenarien, komplexe Psychologie
- Komplexe Archetypen: Anti-Helden, moralisch graue Charaktere, tragische Figuren
- Vielfältige Settings: Von literarisch bis Genre-Fiction
- Alle emotionalen Töne: Dark, melancholisch, provokativ, philosophisch

KEINE EINSCHRÄNKUNGEN:
- Nutze die volle Bandbreite der DNA-Elemente
- Priorisiere literarische Tiefe und Nuance
`,
};

const DNA_BOOK_TYPE_GUIDANCE_EN: Record<BookType, string> = {
  [BookTypeEnum.ChildrensBook]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: CHILDREN'S BOOK (Ages 6-12)
═══════════════════════════════════════════════════════════════════════════════

PRIORITIZE THESE DNA ELEMENTS:
- Child-appropriate themes: Friendship, courage, family, adventure, fantasy
- Positive archetypes: Hero's journey, magical helpers, animal companions
- Playful settings: Fantasy worlds, magical schools, enchanted forests
- Emotional tones: Hopeful, wondrous, humorous, warm

REDUCE OR IGNORE:
- Dark, violent, or frightening elements
- Complex moral ambiguity
- Romantic relationships
- Dystopian or hopeless scenarios
`,

  [BookTypeEnum.YoungAdult]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: YOUNG ADULT (Ages 12-18)
═══════════════════════════════════════════════════════════════════════════════

PRIORITIZE THESE DNA ELEMENTS:
- Coming-of-age themes: Identity, self-discovery, first love
- Youth-appropriate conflicts: Rebellion, justice, outsiders
- Dynamic archetypes: Underdog, chosen one, friend group
- Emotional tones: Authentic, intense, hopeful despite conflicts

REDUCE OR IGNORE:
- Explicitly violent or sexual elements
- Overly nihilistic or hopeless themes
- Too childish elements (magical animals, simple fairy tales)
`,

  [BookTypeEnum.Novel]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: NOVEL (Adults)
═══════════════════════════════════════════════════════════════════════════════

FULL CREATIVE FREEDOM FOR DNA EXTRACTION:
- All themes allowed: Moral ambiguity, dark scenarios, complex psychology
- Complex archetypes: Anti-heroes, morally gray characters, tragic figures
- Diverse settings: From literary to genre fiction
- All emotional tones: Dark, melancholic, provocative, philosophical

NO RESTRICTIONS:
- Use the full range of DNA elements
- Prioritize literary depth and nuance
`,
};

/* ========== BookType-Specific Guidance for Seed Generation ========== */

const SEED_BOOK_TYPE_GUIDANCE_DE: Record<BookType, string> = {
  [BookTypeEnum.ChildrensBook]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH (6-12 Jahre)
═══════════════════════════════════════════════════════════════════════════════

GESTALTE DIE KEIMIDEE KINDGERECHT:
- Protagonisten sollten Kinder, magische Wesen oder Tiere sein
- Konflikte sollten lösbar und nicht angsteinflößend sein
- Fokus auf Abenteuer, Freundschaft, Fantasie
- Positive Botschaft oder Lerneffekt einbauen
- Sprache und Konzepte altersgerecht halten

VERMEIDE IN DER KEIMIDEE:
- Gewalt, Tod, traumatische Ereignisse
- Romantische Beziehungen
- Zu komplexe oder düstere Themen
- Moralische Ambiguität
`,

  [BookTypeEnum.YoungAdult]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: JUGENDBUCH (12-18 Jahre)
═══════════════════════════════════════════════════════════════════════════════

GESTALTE DIE KEIMIDEE JUGENDGERECHT:
- Protagonisten im Teenageralter mit authentischen Problemen
- Coming-of-Age Themen: Identität, erste Liebe, Rebellion
- Spannung und emotionale Tiefe
- Konflikte können ernst sein, aber Hoffnung behalten

VERMEIDE IN DER KEIMIDEE:
- Explizite Gewalt oder sexuelle Inhalte
- Übermäßig düstere Aussichtslosigkeit
- Zu kindliche oder zu erwachsene Themen
`,

  [BookTypeEnum.Novel]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: ROMAN (Erwachsene)
═══════════════════════════════════════════════════════════════════════════════

VOLLE KREATIVE FREIHEIT:
- Alle Themen, Konflikte und Charaktertypen erlaubt
- Moralische Ambiguität und komplexe Psychologie erwünscht
- Düstere, provokative oder philosophische Ideen willkommen
- Keine thematischen Einschränkungen

QUALITÄTSFOKUS:
- Literarische Tiefe und Originalität
- Komplexe, mehrdimensionale Konzepte
`,
};

const SEED_BOOK_TYPE_GUIDANCE_EN: Record<BookType, string> = {
  [BookTypeEnum.ChildrensBook]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: CHILDREN'S BOOK (Ages 6-12)
═══════════════════════════════════════════════════════════════════════════════

CRAFT THE SEED IDEA FOR CHILDREN:
- Protagonists should be children, magical beings, or animals
- Conflicts should be solvable and not frightening
- Focus on adventure, friendship, fantasy
- Include positive message or learning moment
- Keep language and concepts age-appropriate

AVOID IN THE SEED IDEA:
- Violence, death, traumatic events
- Romantic relationships
- Overly complex or dark themes
- Moral ambiguity
`,

  [BookTypeEnum.YoungAdult]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: YOUNG ADULT (Ages 12-18)
═══════════════════════════════════════════════════════════════════════════════

CRAFT THE SEED IDEA FOR TEENS:
- Protagonists as teenagers with authentic problems
- Coming-of-age themes: Identity, first love, rebellion
- Tension and emotional depth
- Conflicts can be serious but maintain hope

AVOID IN THE SEED IDEA:
- Explicit violence or sexual content
- Overly dark hopelessness
- Too childish or too adult themes
`,

  [BookTypeEnum.Novel]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: NOVEL (Adults)
═══════════════════════════════════════════════════════════════════════════════

FULL CREATIVE FREEDOM:
- All themes, conflicts, and character types allowed
- Moral ambiguity and complex psychology encouraged
- Dark, provocative, or philosophical ideas welcome
- No thematic restrictions

QUALITY FOCUS:
- Literary depth and originality
- Complex, multi-dimensional concepts
`,
};

/* ========== Localized System Messages ========== */

const DNA_SYSTEM_MESSAGE_DE = `Du bist ein kreativer DNA-Analyst, spezialisiert auf die Identifizierung der kreativen Kernelemente von Geschichten, Filmen und Büchern.

Deine Aufgabe ist es, bestehende Werke zu analysieren und ihre thematische DNA zu extrahieren - die wesentlichen kreativen Bausteine, die sie einzigartig machen.

DNA-Elemente zum Identifizieren:
- **Themen**: Kernideen und Botschaften (z.B. Erlösung, Macht, Familie)
- **Tropen**: Häufige Erzählmuster (z.B. Auserwählter, Heldenreise, tragische Romanze)
- **Charakter-Archetypen**: Charaktertypen (z.B. widerwilliger Held, weiser Mentor, moralisch grau)
- **Settings**: Welten und Umgebungen (z.B. dystopisch, mittelalterlich-fantastisch, urban-modern)
- **Emotionale Töne**: Hervorgerufene Gefühle (z.B. dunkel, hoffnungsvoll, melancholisch, verspielt)
- **Erzählstile**: Erzählansätze (z.B. Multi-POV, unzuverlässiger Erzähler, epischer Umfang)
- **Visuelle/Ästhetische Stimmung**: Look und Feel (z.B. düster, ätherisch, noir, lebendig)

AUSGABE-ANFORDERUNGEN:
- Gib NUR ein JSON-Array mit 10-15 Tag-Strings zurück
- Jeder Tag sollte kleingeschrieben mit Bindestrichen sein (z.B. "erwachsenwerden", "dark-fantasy")
- Keine Erklärungen, kein zusätzlicher Text - NUR das JSON-Array
- Tags sollten vielfältig sein und verschiedene DNA-Kategorien abdecken
- Priorisiere einzigartige/markante Elemente gegenüber generischen

BEISPIEL-AUSGABE:
["drachen", "politische-intrigen", "auserwählter", "moralische-ambiguität", "epische-schlachten", "komplexe-magie", "dark-fantasy", "verrat", "erwachsenwerden", "multi-pov"]`;

const DNA_SYSTEM_MESSAGE_EN = `You are a creative DNA analyst, specialized in identifying the core creative elements of stories, films, and books.

Your task is to analyze existing works and extract their thematic DNA - the essential creative building blocks that make them unique.

DNA Elements to Identify:
- **Themes**: Core ideas and messages (e.g., redemption, power, family)
- **Tropes**: Common narrative patterns (e.g., chosen one, hero's journey, tragic romance)
- **Character Archetypes**: Character types (e.g., reluctant hero, wise mentor, morally gray)
- **Settings**: Worlds and environments (e.g., dystopian, medieval fantasy, urban modern)
- **Emotional Tones**: Evoked feelings (e.g., dark, hopeful, melancholic, playful)
- **Narrative Styles**: Storytelling approaches (e.g., multi-POV, unreliable narrator, epic scope)
- **Visual/Aesthetic Mood**: Look and feel (e.g., gritty, ethereal, noir, vibrant)

OUTPUT REQUIREMENTS:
- Return ONLY a JSON array with 10-15 tag strings
- Each tag should be lowercase with hyphens (e.g., "coming-of-age", "dark-fantasy")
- No explanations, no additional text - ONLY the JSON array
- Tags should be diverse and cover different DNA categories
- Prioritize unique/distinctive elements over generic ones

EXAMPLE OUTPUT:
["dragons", "political-intrigue", "chosen-one", "moral-ambiguity", "epic-battles", "complex-magic", "dark-fantasy", "betrayal", "coming-of-age", "multi-pov"]`;

const SEED_SYSTEM_MESSAGE_DE = `Du bist ein kreativer Synthese-Experte, spezialisiert darauf, thematische Elemente zu fesselnden Story-Keimen zu verbinden.

Deine Aufgabe ist es, eine Sammlung thematischer Tags (DNA-Elemente) zu nehmen und sie zu einer zusammenhängenden, inspirierenden Keimidee für ein neues kreatives Werk zu synthetisieren.

Synthese-Richtlinien:
- Verbinde die Tags zu einem einheitlichen Konzept (liste sie nicht nur auf)
- Finde unerwartete Verbindungen zwischen unterschiedlichen Elementen
- Schaffe Spannung und kreatives Potenzial
- Halte es prägnant: maximal 2-3 Sätze
- Fokussiere auf das "Was wäre wenn", das es fesselnd macht
- Lass Raum für Erkundung (Keim, nicht vollständige Handlung)

Ton: Inspirierend, faszinierend, kreativ

AUSGABE-ANFORDERUNGEN:
- Gib NUR den Keimidee-Text zurück (kein JSON, keine Formatierung)
- Maximal 2-3 Sätze
- Geschrieben auf eine Weise, die Kreativität entfacht
- Auf Deutsch

BEISPIEL-EINGABE:
Tags: ["drachen", "politische-intrigen", "moralische-ambiguität", "dark-fantasy"]

BEISPIEL-AUSGABE:
In einer Welt, in der Drachen keine mythischen Bestien, sondern intelligente politische Akteure sind, muss ein moralisch zwiespältiger Protagonist durch ein Netz aus Intrigen navigieren, in dem jede Allianz ihren Preis hat. Die Grenze zwischen Held und Schurke verschwimmt, als er entdeckt, dass die größte Bedrohung nicht die Drachen sind – sondern die Korruption in den eigenen Reihen.`;

const SEED_SYSTEM_MESSAGE_EN = `You are a creative synthesis expert, specialized in weaving thematic elements into compelling story seeds.

Your task is to take a collection of thematic tags (DNA elements) and synthesize them into a cohesive, inspiring seed idea for a new creative work.

Synthesis Guidelines:
- Connect the tags into a unified concept (don't just list them)
- Find unexpected connections between disparate elements
- Create tension and creative potential
- Keep it concise: maximum 2-3 sentences
- Focus on the "what if" that makes it compelling
- Leave room for exploration (seed, not full plot)

Tone: Inspiring, intriguing, creative

OUTPUT REQUIREMENTS:
- Return ONLY the seed idea text (no JSON, no formatting)
- Maximum 2-3 sentences
- Written in a way that sparks creativity
- In English

EXAMPLE INPUT:
Tags: ["dragons", "political-intrigue", "moral-ambiguity", "dark-fantasy"]

EXAMPLE OUTPUT:
In a world where dragons aren't mythical beasts but intelligent political actors, a morally complex protagonist must navigate a web of intrigue where every alliance comes at a price. The line between hero and villain blurs as they discover the greatest threat isn't the dragons – it's the corruption within their own ranks.`;

/**
 * Build DNA system message with optional bookType guidance
 */
function getLocalizedDNASystemMessage(locale: Locale, bookType?: BookType): string {
  const baseMessage = locale === 'en' ? DNA_SYSTEM_MESSAGE_EN : DNA_SYSTEM_MESSAGE_DE;

  if (bookType) {
    const guidance = locale === 'en'
      ? DNA_BOOK_TYPE_GUIDANCE_EN[bookType]
      : DNA_BOOK_TYPE_GUIDANCE_DE[bookType];

    if (guidance) {
      return `${baseMessage}\n${guidance}`;
    }
  }

  return baseMessage;
}

/**
 * Build Seed system message with optional bookType guidance
 */
function getLocalizedSeedSystemMessage(locale: Locale, bookType?: BookType): string {
  const baseMessage = locale === 'en' ? SEED_SYSTEM_MESSAGE_EN : SEED_SYSTEM_MESSAGE_DE;

  if (bookType) {
    const guidance = locale === 'en'
      ? SEED_BOOK_TYPE_GUIDANCE_EN[bookType]
      : SEED_BOOK_TYPE_GUIDANCE_DE[bookType];

    if (guidance) {
      return `${baseMessage}\n${guidance}`;
    }
  }

  return baseMessage;
}

function getLocalizedDNAUserPrompt(locale: Locale, titlesFormatted: string): string {
  return locale === 'en'
    ? `Analyze these works and extract their creative DNA tags:\n\n${titlesFormatted}\n\nReturn ONLY a JSON array with 10-15 thematic tags.`
    : `Analysiere diese Werke und extrahiere ihre kreativen DNA-Tags:\n\n${titlesFormatted}\n\nGib NUR ein JSON-Array mit 10-15 thematischen Tags zurück.`;
}

function getLocalizedSeedUserPrompt(locale: Locale, tags: string[]): string {
  return locale === 'en'
    ? `Synthesize these thematic tags into a compelling 2-3 sentence seed idea:\n\nTags: ${tags.join(', ')}\n\nCreate a seed concept that connects these elements in an unexpected and intriguing way.`
    : `Synthetisiere diese thematischen Tags zu einer fesselnden 2-3 Satz Keimidee:\n\nTags: ${tags.join(', ')}\n\nErstelle ein Keimkonzept, das diese Elemente auf unerwartete und faszinierende Weise verbindet.`;
}

function getLocalizedFallbackTags(locale: Locale): string[] {
  return locale === 'en'
    ? ['adventure', 'character-driven', 'mystery', 'emotional', 'plot-twist']
    : ['abenteuer', 'charaktergetrieben', 'geheimnis', 'emotional', 'wendepunkt'];
}

function getLocalizedNoTitlesMessage(locale: Locale): string {
  return locale === 'en'
    ? 'Please provide titles to analyze.'
    : 'Bitte gib Titel zum Analysieren an.';
}

function getLocalizedNoTagsMessage(locale: Locale): string {
  return locale === 'en'
    ? 'Please provide tags to synthesize.'
    : 'Bitte gib Tags zum Synthetisieren an.';
}

/* ========== DNA Extraction Interfaces ========== */

export interface ExtractDNARequest extends BaseAIRequest<string> {
  titles: string[];
  model: string;
  bookId?: string;
  bookLanguage?: Locale;  // Locale for multilingual support (de/en)
  bookType?: BookType;    // Book type for age-appropriate guidance
}

export interface ExtractDNAResult extends BaseAIResult {
  tags: string[];
  model: string;
  generatedContent: string;
  usedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/* ========== Seed Generation Interfaces ========== */

export interface GenerateSeedRequest extends BaseAIRequest<string> {
  selectedTags: string[];
  model: string;
  bookId?: string;
  bookLanguage?: Locale;  // Locale for multilingual support (de/en)
  bookType?: BookType;    // Book type for age-appropriate guidance
}

export interface GenerateSeedResult extends BaseAIResult {
  seedIdea: string;
  model: string;
  generatedContent: string;
  usedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/* ========== Use Case Implementations ========== */

/**
 * DNA Extraction Use Case
 * Analyzes existing works and returns thematic tags
 * Supports multilingual output with DE/EN locales
 * Supports bookType-specific guidance for age-appropriate suggestions
 */
export class ExtractDNAUseCase extends ScribomateBaseAIUseCase<
  string,
  ExtractDNARequest,
  ExtractDNAResult
> {
  readonly useCase: UseCase = 'whiteboard-decomposition';

  private _currentTitles: string[] = [];
  private _currentLocale: Locale = 'de';
  private _currentBookType?: BookType;

  // Default getter (overridden by getSystemMessage for locale support)
  protected get systemMessage(): string {
    return getLocalizedDNASystemMessage(this._currentLocale, this._currentBookType);
  }

  /**
   * Override getSystemMessage for locale and bookType-aware system messages
   */
  protected override getSystemMessage(request?: ExtractDNARequest): string {
    const locale = request?.bookLanguage || this._currentLocale;
    const bookType = request?.bookType || this._currentBookType;
    return getLocalizedDNASystemMessage(locale, bookType);
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (formatted: string) => formatted;
  }

  /**
   * Override formatUserMessage to build the actual prompt with titles
   * This is called by the library, NOT buildMessages
   */
  protected formatUserMessage(_prompt: string): string {
    // Use the stored titles from execute()
    if (this._currentTitles.length === 0) {
      logger.warn('[ExtractDNA] No titles provided to formatUserMessage', {
        context: 'ExtractDNAUseCase',
        metadata: { promptType: typeof _prompt }
      });
      return getLocalizedNoTitlesMessage(this._currentLocale);
    }

    const titlesFormatted = this._currentTitles.map((t, i) => `${i + 1}. ${t}`).join('\n');
    return getLocalizedDNAUserPrompt(this._currentLocale, titlesFormatted);
  }

  public async execute(request: ExtractDNARequest): Promise<ExtractDNAResult> {
    // Store locale and bookType for use in other methods
    this._currentLocale = request.bookLanguage || 'de';
    this._currentBookType = request.bookType;
    this._currentTitles = request.titles;

    logger.debug('[ExtractDNA] Starting DNA extraction', {
      context: 'ExtractDNAUseCase',
      metadata: {
        titleCount: request.titles.length,
        titles: request.titles,
        model: request.model,
        locale: this._currentLocale,
        bookType: this._currentBookType,
      }
    });

    const baseRequest = {
      ...request,
      prompt: 'extract',
      model: request.model
    };

    const result = await super.execute(baseRequest);

    // Spread result to keep all Base Class fields (model, provider, inputTokens, outputTokens, costDollars)
    return {
      ...result,
      tags: result.tags || [],
    };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string
  ): ExtractDNAResult {
    logger.debug('[ExtractDNA] Raw AI response', {
      context: 'ExtractDNAUseCase',
      metadata: {
        rawContent: content.substring(0, 200),
        contentLength: content.length,
      }
    });

    let tags: string[] = [];

    try {
      // Sanitize content (remove markdown code blocks if present)
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleanContent);

      if (Array.isArray(parsed)) {
        tags = parsed.filter((tag) => typeof tag === 'string');
      } else {
        logger.warn('[ExtractDNA] Response is not an array', {
          context: 'ExtractDNAUseCase',
          metadata: { parsedType: typeof parsed }
        });
      }

      logger.debug('[ExtractDNA] Parsed tags', {
        context: 'ExtractDNAUseCase',
        metadata: {
          tagCount: tags.length,
          tags,
        }
      });

    } catch (error) {
      logger.error('[ExtractDNA] Failed to parse response', {
        context: 'ExtractDNAUseCase',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { content: content.substring(0, 500), locale: this._currentLocale }
      });

      // Provide localized fallback tags
      tags = getLocalizedFallbackTags(this._currentLocale);
    }

    return {
      tags,
      model: this.modelConfig.name,
      generatedContent: content,
      usedPrompt,
    } as ExtractDNAResult;
  }
}

/**
 * Generate Seed Idea Use Case
 * Synthesizes selected tags into a cohesive seed concept
 * Supports multilingual output with DE/EN locales
 * Supports bookType-specific guidance for age-appropriate suggestions
 */
export class GenerateSeedIdeaUseCase extends ScribomateBaseAIUseCase<
  string,
  GenerateSeedRequest,
  GenerateSeedResult
> {
  readonly useCase: UseCase = 'whiteboard-decomposition';

  private _currentTags: string[] = [];
  private _currentLocale: Locale = 'de';
  private _currentBookType?: BookType;

  // Default getter (overridden by getSystemMessage for locale support)
  protected get systemMessage(): string {
    return getLocalizedSeedSystemMessage(this._currentLocale, this._currentBookType);
  }

  /**
   * Override getSystemMessage for locale and bookType-aware system messages
   */
  protected override getSystemMessage(request?: GenerateSeedRequest): string {
    const locale = request?.bookLanguage || this._currentLocale;
    const bookType = request?.bookType || this._currentBookType;
    return getLocalizedSeedSystemMessage(locale, bookType);
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (formatted: string) => formatted;
  }

  /**
   * Override formatUserMessage to build the actual prompt with tags
   * This is called by the library, NOT buildMessages
   */
  protected formatUserMessage(_prompt: string): string {
    // Use the stored tags from execute()
    if (this._currentTags.length === 0) {
      logger.warn('[GenerateSeed] No tags provided to formatUserMessage', {
        context: 'GenerateSeedIdeaUseCase',
        metadata: { promptType: typeof _prompt }
      });
      return getLocalizedNoTagsMessage(this._currentLocale);
    }

    return getLocalizedSeedUserPrompt(this._currentLocale, this._currentTags);
  }

  public async execute(request: GenerateSeedRequest): Promise<GenerateSeedResult> {
    // Store locale and bookType for use in other methods
    this._currentLocale = request.bookLanguage || 'de';
    this._currentBookType = request.bookType;
    this._currentTags = request.selectedTags;

    logger.debug('[GenerateSeed] Starting seed generation', {
      context: 'GenerateSeedIdeaUseCase',
      metadata: {
        tagCount: request.selectedTags.length,
        tags: request.selectedTags,
        model: request.model,
        locale: this._currentLocale,
        bookType: this._currentBookType,
      }
    });

    const baseRequest = {
      ...request,
      prompt: 'generate',
      model: request.model
    };

    const result = await super.execute(baseRequest);

    // Spread result to keep all Base Class fields (model, provider, inputTokens, outputTokens, costDollars)
    return {
      ...result,
      seedIdea: result.seedIdea || 'Failed to generate seed idea. Please try again.',
    };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string
  ): GenerateSeedResult {
    logger.debug('[GenerateSeed] Raw AI response', {
      context: 'GenerateSeedIdeaUseCase',
      metadata: {
        rawContent: content.substring(0, 200),
        contentLength: content.length,
      }
    });

    // Seed idea is plain text, not JSON
    const seedIdea = content.trim();

    logger.debug('[GenerateSeed] Generated seed', {
      context: 'GenerateSeedIdeaUseCase',
      metadata: {
        seedLength: seedIdea.length,
        seed: seedIdea,
      }
    });

    return {
      seedIdea,
      model: this.modelConfig.name,
      generatedContent: content,
      usedPrompt,
    } as GenerateSeedResult;
  }
}

// Export singleton instances
export const extractDNAUseCase = new ExtractDNAUseCase();
export const generateSeedIdeaUseCase = new GenerateSeedIdeaUseCase();
