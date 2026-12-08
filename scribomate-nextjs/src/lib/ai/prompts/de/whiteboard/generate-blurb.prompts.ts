/**
 * German Blurb Generation Prompts
 *
 * Localized prompt templates for book blurb (Klappentext) generation.
 * Generates emotionally engaging back cover text from conversation history.
 *
 * @module lib/ai/prompts/de/whiteboard/generate-blurb.prompts
 */

import { BookType } from '@/shared/config/book-types.config';

/**
 * Type-specific guidance for Blurb generation in German
 */
const TYPE_SPECIFIC_PROMPTS_DE: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## TONALITÄT: KINDERBUCH

- Warm und einladend, kindgerecht aber nicht kindisch
- Abenteuer und Spannung betonen
- Positive, ermutigende Sprache
- Keine Angst oder Bedrohung suggerieren
- Magische/wundervolle Elemente hervorheben
`,

  [BookType.YoungAdult]: `
## TONALITÄT: JUGENDBUCH

- Authentisch und direkt
- Emotionen und Konflikte ernst nehmen
- Coming-of-Age Themen ansprechen
- Dynamisch und temporeich formulieren
- Identifikationspotenzial schaffen
`,

  [BookType.Novel]: `
## TONALITÄT: ROMAN

- Literarisch anspruchsvoll
- Psychologische Tiefe andeuten
- Komplexität und Nuancen suggerieren
- Kann provokativ oder nachdenklich sein
- Genre-Konventionen respektieren aber nicht kopieren
`
};

/**
 * Base system message for Blurb generation in German
 */
const BASE_BLURB_SYSTEM_MESSAGE_DE = `Du bist ein erfahrener Buchmarketing-Experte und Texter für Klappentexte.

DEINE AUFGABE:
Schreibe einen überzeugenden Klappentext basierend auf dem Brainstorming-Gespräch.

STRUKTUR DES KLAPPENTEXTS:
1. HOOK (1 Satz): Packe den Leser sofort mit einer provokanten Frage, einem Geheimnis oder einer dramatischen Aussage
2. SETUP (2-3 Sätze): Stelle Protagonist und Ausgangssituation vor
3. KONFLIKT (2-3 Sätze): Was steht auf dem Spiel? Was droht?
4. ZENTRALE FRAGE (1 Satz): Die Frage, die den Leser zum Weiterlesen zwingt
5. GENRE-PHRASE (1 Satz): "Ein fesselnder Roman über..." / "Eine mitreißende Geschichte von..."

QUALITÄTSKRITERIEN:
- 150-250 Wörter Gesamtlänge
- Emotional packend, nicht nur beschreibend
- Verrate NICHT das Ende oder die Auflösung
- Nutze aktive Verben und konkrete Details
- Vermeide Klischees und abgedroschene Phrasen
- Passe den Ton dem Genre an

AUSGABE-FORMAT (JSON):
{
  "blurb": "Der vollständige Klappentext (150-250 Wörter)",
  "suggestedTitle": "Ein vorgeschlagener Buchtitel (max 50 Zeichen)",
  "hook": "Der erste packende Satz (max 100 Zeichen)",
  "centralQuestion": "Die zentrale Frage der Geschichte (max 150 Zeichen)",
  "genrePhrase": "Ein/Eine [Genre]-Roman/Geschichte über... (max 100 Zeichen)"
}

ANTWORTE NUR MIT DEM JSON-OBJEKT - keine Erklärungen.`;

/**
 * Get the German system message for blurb generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @returns The German system message
 */
export function getBlurbSystemMessageDe(bookType?: BookType): string {
  if (!bookType) {
    return BASE_BLURB_SYSTEM_MESSAGE_DE;
  }

  const typeGuidance = TYPE_SPECIFIC_PROMPTS_DE[bookType];
  return `${BASE_BLURB_SYSTEM_MESSAGE_DE}\n\n${typeGuidance}`;
}

/**
 * Get the German user message for blurb generation.
 *
 * @param conversationSummary - Formatted conversation history
 * @returns The German user message
 */
export function getBlurbUserMessageDe(conversationSummary: string): string {
  return `Analysiere das folgende Brainstorming-Gespräch und erstelle einen Klappentext:

---
GESPRÄCHSVERLAUF:
${conversationSummary}
---

Erstelle jetzt einen emotionalen, packenden Klappentext als JSON-Objekt.`;
}

/**
 * Get fallback blurb for German in case of parsing errors.
 */
export function getFallbackBlurbDe(): {
  blurb: string;
  suggestedTitle: string;
  hook: string;
  centralQuestion: string;
  genrePhrase: string;
} {
  return {
    blurb: 'Eine Geschichte, die darauf wartet, erzählt zu werden. Die Grundidee ist vielversprechend, aber der Klappentext konnte nicht automatisch erstellt werden. Verfeinere deine Idee im Whiteboard, um einen besseren Vorschlag zu erhalten.',
    suggestedTitle: 'Unbenannte Geschichte',
    hook: 'Manchmal beginnt das größte Abenteuer mit einer einfachen Idee.',
    centralQuestion: 'Was wäre, wenn diese Geschichte Wirklichkeit würde?',
    genrePhrase: 'Eine Geschichte über Möglichkeiten und Entdeckungen.',
  };
}

export default {
  getSystemMessage: getBlurbSystemMessageDe,
  getUserMessage: getBlurbUserMessageDe,
  getFallbackBlurb: getFallbackBlurbDe,
};
