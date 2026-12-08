/**
 * Book Type Prompt Builder
 *
 * Builds type-specific prompt sections for AI messages.
 * Central utility to ensure consistent type-awareness across all prompts.
 *
 * Note: This builder outputs German prompts by default.
 * For locale-specific prompts, use the prompt templates in src/lib/ai/prompts/{locale}/
 */
import { BookType, BOOK_TYPE_METADATA } from '../../config/book-types.config';

// Display names for book types (used in prompts)
const BOOK_TYPE_DISPLAY_NAMES: Record<BookType, { de: string; en: string }> = {
  [BookType.ChildrensBook]: { de: 'Kinderbuch', en: "Children's Book" },
  [BookType.YoungAdult]: { de: 'Jugendbuch', en: 'Young Adult' },
  [BookType.Novel]: { de: 'Roman', en: 'Novel' },
};

export class BookTypePromptBuilder {
  /**
   * Gets the display name for a book type in the specified locale
   */
  static getDisplayName(bookType: BookType, locale: 'de' | 'en' = 'de'): string {
    return BOOK_TYPE_DISPLAY_NAMES[bookType]?.[locale] ?? bookType;
  }

  /**
   * Generates the type-specific instruction block for system prompts
   * @param bookType The book type
   * @param locale The locale for output ('de' or 'en')
   */
  static getTypeInstructions(bookType: BookType, locale: 'de' | 'en' = 'de'): string {
    const metadata = BOOK_TYPE_METADATA[bookType];
    const displayName = this.getDisplayName(bookType, locale);

    if (locale === 'en') {
      const instructions: string[] = [
        `\n## BOOK TYPE REQUIREMENTS: ${displayName.toUpperCase()}`,
        `Target audience: ${metadata.targetAgeRange} years`,
        `Language complexity: ${this.translateComplexity(metadata.languageComplexity, 'en')}`,
        `Tone: ${metadata.tone}`,
        `Structure: ${metadata.structureGuidance}`
      ];

      if (metadata.maxSentenceLength) {
        instructions.push(`Maximum sentence length: ${metadata.maxSentenceLength} words`);
      }

      if (metadata.themes.length > 0 && metadata.themes[0] !== 'any') {
        instructions.push(`Preferred themes: ${metadata.themes.join(', ')}`);
      }

      if (metadata.avoidThemes.length > 0) {
        instructions.push(`AVOID: ${metadata.avoidThemes.join(', ')}`);
      }

      return instructions.join('\n');
    }

    // German (default)
    const instructions: string[] = [
      `\n## BUCHTYP-VORGABEN: ${displayName.toUpperCase()}`,
      `Zielgruppe: ${metadata.targetAgeRange} Jahre`,
      `Sprachkomplexität: ${this.translateComplexity(metadata.languageComplexity, 'de')}`,
      `Ton: ${this.translateMetadata(metadata.tone, locale)}`,
      `Struktur: ${this.translateMetadata(metadata.structureGuidance, locale)}`
    ];

    if (metadata.maxSentenceLength) {
      instructions.push(`Maximale Satzlänge: ${metadata.maxSentenceLength} Wörter`);
    }

    if (metadata.themes.length > 0 && metadata.themes[0] !== 'any') {
      instructions.push(`Bevorzugte Themen: ${this.translateThemes(metadata.themes, locale)}`);
    }

    if (metadata.avoidThemes.length > 0) {
      instructions.push(`VERMEIDEN: ${this.translateThemes(metadata.avoidThemes, locale)}`);
    }

    return instructions.join('\n');
  }

  /**
   * Translates language complexity
   */
  private static translateComplexity(
    complexity: 'simple' | 'accessible' | 'varied' | 'sophisticated',
    locale: 'de' | 'en' = 'de'
  ): string {
    const translations: Record<string, { de: string; en: string }> = {
      simple: { de: 'Einfach (kindgerecht)', en: 'Simple (child-friendly)' },
      accessible: { de: 'Zugänglich (jugendgerecht)', en: 'Accessible (teen-appropriate)' },
      varied: { de: 'Variabel (kontextabhängig)', en: 'Varied (context-dependent)' },
      sophisticated: { de: 'Anspruchsvoll (literarisch)', en: 'Sophisticated (literary)' }
    };
    return translations[complexity]?.[locale] ?? complexity;
  }

  /**
   * Translates metadata strings (tone, structure) from English to German
   */
  private static translateMetadata(text: string, locale: 'de' | 'en'): string {
    if (locale === 'en') return text;

    // German translations for common metadata terms
    const translations: Record<string, string> = {
      'warm, encouraging, playful': 'warm, ermutigend, spielerisch',
      'emotional, authentic, fast-paced': 'emotional, authentisch, temporeich',
      'literary, nuanced, character-driven': 'literarisch, nuanciert, charaktergetrieben',
      'Short chapters, clear plot arc, happy or hopeful ending': 'Kurze Kapitel, klarer Handlungsbogen, fröhliches oder hoffnungsvolles Ende',
      'Relatable protagonist, emotional stakes, coming-of-age arc': 'Nachvollziehbarer Protagonist, emotionale Einsätze, Erwachsenwerden-Handlungsbogen',
      'Complex plot, multiple subplots, character development arcs': 'Komplexe Handlung, mehrere Nebenhandlungen, Charakterentwicklungsbögen',
    };
    return translations[text] ?? text;
  }

  /**
   * Translates theme arrays from English to German
   */
  private static translateThemes(themes: string[], locale: 'de' | 'en'): string {
    if (locale === 'en') return themes.join(', ');

    const themeTranslations: Record<string, string> = {
      'friendship': 'Freundschaft',
      'learning': 'Lernen',
      'adventure': 'Abenteuer',
      'family': 'Familie',
      'identity': 'Identität',
      'first love': 'erste Liebe',
      'self-discovery': 'Selbstfindung',
      'rebellion': 'Rebellion',
      'any': 'beliebig',
      'violence': 'Gewalt',
      'death': 'Tod',
      'romance': 'Romantik',
      'complex moral dilemmas': 'komplexe moralische Dilemmata',
      'explicit content': 'explizite Inhalte',
      'gratuitous violence': 'grundlose Gewalt',
    };

    return themes.map(t => themeTranslations[t] ?? t).join(', ');
  }

  /**
   * Generates language-specific writing instructions based on book type
   * @param bookType The book type
   * @param locale The locale for output ('de' or 'en')
   */
  static getLanguageGuidelines(bookType: BookType, locale: 'de' | 'en' = 'de'): string {
    if (locale === 'en') {
      return this.getEnglishLanguageGuidelines(bookType);
    }
    return this.getGermanLanguageGuidelines(bookType);
  }

  private static getGermanLanguageGuidelines(bookType: BookType): string {
    switch (bookType) {
      case BookType.ChildrensBook:
        return `
## SPRACHRICHTLINIEN (KINDERBUCH)
- Verwende einfache, klare Wörter, die Kinder von 3-13 Jahren verstehen
- Halte Sätze kurz (maximal 15 Wörter)
- Vermeide komplexe Nebensatzkonstruktionen
- Nutze überwiegend aktive Formulierungen
- Baue Dialoge ein, um Szenen lebendig zu machen
- Erkläre unbekannte Konzepte natürlich im Kontext
- Nutze Wiederholungen für Betonung und Einprägsamkeit
- Halte durchgehend einen warmen, ermutigenden Ton
`;

      case BookType.YoungAdult:
        return `
## SPRACHRICHTLINIEN (JUGENDBUCH)
- Verwende zugängliche, aber nicht vereinfachte Sprache
- Erlaube emotionale Intensität und Authentizität
- Nutze zeitgemäße Dialogmuster
- Balance zwischen Innenschau und Handlung
- Vermeide belehrenden oder herablassenden Ton
- Lass Stimme und Persönlichkeit in der Erzählung durchscheinen
- Halte das Tempo dynamisch - Jugendliche haben kurze Aufmerksamkeitsspannen
`;

      case BookType.Novel:
        return `
## SPRACHRICHTLINIEN (ROMAN)
- Nutze anspruchsvolles Vokabular und variierende Satzstrukturen
- Erlaube literarische Techniken: Metaphern, Symbolik, Vorausdeutungen
- Entwickle distinkte Charakterstimmen
- Balance zwischen Zeigen und Erzählen
- Nutze Subtext und Nuancen in Dialogen
- Baue Atmosphäre durch präzise Beschreibungen auf
- Variiere das Tempo bewusst für emotionale Wirkung
`;

      default:
        return '';
    }
  }

  private static getEnglishLanguageGuidelines(bookType: BookType): string {
    switch (bookType) {
      case BookType.ChildrensBook:
        return `
## LANGUAGE GUIDELINES (CHILDREN'S BOOK)
- Use simple, clear words that children ages 3-13 can understand
- Keep sentences short (maximum 15 words)
- Avoid complex subordinate clause constructions
- Use predominantly active voice
- Include dialogue to make scenes come alive
- Explain unfamiliar concepts naturally in context
- Use repetition for emphasis and memorability
- Maintain a warm, encouraging tone throughout
`;

      case BookType.YoungAdult:
        return `
## LANGUAGE GUIDELINES (YOUNG ADULT)
- Use accessible but not simplified language
- Allow emotional intensity and authenticity
- Use contemporary dialogue patterns
- Balance between introspection and action
- Avoid preachy or condescending tone
- Let voice and personality shine through the narrative
- Keep the pace dynamic - teens have short attention spans
`;

      case BookType.Novel:
        return `
## LANGUAGE GUIDELINES (NOVEL)
- Use sophisticated vocabulary and varied sentence structures
- Allow literary techniques: metaphors, symbolism, foreshadowing
- Develop distinct character voices
- Balance between showing and telling
- Use subtext and nuance in dialogue
- Build atmosphere through precise descriptions
- Vary pacing deliberately for emotional impact
`;

      default:
        return '';
    }
  }

  /**
   * Combines type instructions with base prompt
   */
  static enhancePrompt(basePrompt: string, bookType: BookType, locale: 'de' | 'en' = 'de'): string {
    const typeInstructions = this.getTypeInstructions(bookType, locale);
    const languageGuidelines = this.getLanguageGuidelines(bookType, locale);

    return `${basePrompt}\n${typeInstructions}\n${languageGuidelines}`;
  }

  /**
   * Returns a brief type context string for user prompts
   */
  static getTypeContext(bookType: BookType, locale: 'de' | 'en' = 'de'): string {
    const metadata = BOOK_TYPE_METADATA[bookType];
    const displayName = this.getDisplayName(bookType, locale);

    if (locale === 'en') {
      return `[Book type: ${displayName}, Target audience: ${metadata.targetAgeRange} years]`;
    }
    return `[Buchtyp: ${displayName}, Zielgruppe: ${metadata.targetAgeRange} Jahre]`;
  }
}
