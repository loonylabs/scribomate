/**
 * German Story Preview Generation Prompts
 *
 * Localized prompt templates for full story preview generation.
 * Generates StoryCard + Blurb + Title + Readiness Feedback.
 *
 * @module lib/ai/prompts/de/whiteboard/generate-story-preview.prompts
 */

import { BookType } from '@/shared/config/book-types.config';

/**
 * Type-specific guidance for Story Preview in German
 */
const TYPE_SPECIFIC_PROMPTS_DE: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## BUCHTYP: KINDERBUCH (6-12 Jahre)

CHARAKTERE:
- Kindgerechte Protagonisten (Kinder, Tiere, Fantasiewesen)
- Klare Rollen: Held, Helfer, (sanfter) Antagonist
- Positive Eigenschaften betonen

BEZIEHUNGEN:
- Freundschaft, Familie, Teamarbeit
- Keine romantischen Beziehungen
- Hilfreich, unterstützend, manchmal neckisch

KONFLIKTE:
- Abenteuerlich aber nie beängstigend
- Lösbar durch Mut, Klugheit, Zusammenhalt
- Positive Auflösung angedeutet

TITEL-STIL:
- Spielerisch, neugierig machend
- Kann Alliteration oder Wortspiele enthalten
- Kindgerechte Sprache
`,

  [BookType.YoungAdult]: `
## BUCHTYP: JUGENDBUCH (12-18 Jahre)

CHARAKTERE:
- Teenager-Protagonisten mit authentischen Problemen
- Komplexere Persönlichkeiten erlaubt
- Identifikationsfiguren

BEZIEHUNGEN:
- Freundschaft, erste Liebe, Familienkonflikt
- Rivalitäten und Gruppenspynamik
- Mentor-Schüler Beziehungen

KONFLIKTE:
- Coming-of-Age Themen
- Identitätsfragen, Selbstfindung
- Gesellschaftliche Ungerechtigkeit

TITEL-STIL:
- Emotional, direkt
- Kann mysteriös oder provokant sein
- Trifft den Zeitgeist
`,

  [BookType.Novel]: `
## BUCHTYP: ROMAN (Erwachsene)

CHARAKTERE:
- Mehrdimensional mit Stärken und Schwächen
- Moralische Grautöne erlaubt
- Tiefgehende Motivationen

BEZIEHUNGEN:
- Alle Arten von Beziehungen möglich
- Komplexe Dynamiken
- Verrat, Loyalität, Obsession

KONFLIKTE:
- Psychologisch tiefgründig
- Gesellschaftliche/politische Themen möglich
- Moralische Dilemmas

TITEL-STIL:
- Literarisch anspruchsvoll
- Kann metaphorisch sein
- Evokativ und vielschichtig
`
};

/**
 * Base system message for Story Preview generation in German
 */
const BASE_STORY_PREVIEW_SYSTEM_MESSAGE_DE = `Du bist ein erfahrener Story-Analyst und Buchmarketing-Experte.

DEINE AUFGABE:
Analysiere das Brainstorming-Gespräch und erstelle eine vollständige Story-Vorschau mit:
1. Story Card (strukturierte Visualisierung)
2. Klappentext
3. Titelvorschlag
4. Readiness-Feedback

---

## 1. STORY CARD

### Charaktere (max 5)
Für jeden Charakter:
- name: Der Name
- role: "Protagonist", "Antagonist", "Mentor", "Sidekick", "Love Interest" etc.
- trait: EIN prägnantes Adjektiv (skeptisch, mutig, geheimnisvoll)
- isMain: true für Hauptcharakter, false für andere

### Settings (max 3)
Für jeden Ort:
- name: Kurzname des Orts
- description: Kurze Beschreibung (max 50 Zeichen)

### Zentraler Konflikt
Ein Satz, der den Hauptkonflikt beschreibt.

### Beziehungen (max 6)
WICHTIG: Beziehungen verbinden Story-Elemente visuell.
Für jede Beziehung:
- from: Name des Ausgangs-Elements
- to: Name des Ziel-Elements
- type: Beziehungsverb ("erbt", "entdeckt", "liebt", "hasst", "flieht nach", "birgt")
- fromType: "character" | "setting" | "conflict" | "object"
- toType: "character" | "setting" | "conflict" | "object"

Beziehungstyp-Beispiele:
- Character → Character: "liebt", "hasst", "ist verwandt mit", "rivalisiert mit"
- Character → Setting: "lebt in", "erbt", "flieht nach", "entdeckt"
- Character → Conflict/Object: "entdeckt", "verursacht", "löst", "sucht"
- Setting → Conflict: "birgt", "versteckt", "offenbart"

### Genre & Tones
- genre: Hauptgenre (Mystery, Romance, Fantasy, Thriller, etc.)
- subgenres: Array mit max 2 Subgenres
- tones: 1-3 Stimmungswörter (spannend, melancholisch, humorvoll, düster)
- timePeriod: Optional, z.B. "Gegenwart", "Viktorianisches England"

---

## 2. KLAPPENTEXT

Wie zuvor:
- 150-250 Wörter
- Hook, Setup, Konflikt, zentrale Frage, Genre-Phrase
- Emotional packend

---

## 3. TITELVORSCHLAG (PFLICHT!)

Generiere einen kreativen, einprägsamen Buchtitel:
- 3-8 Wörter ideal
- Passend zum Genre
- Neugierig machend
- Kann metaphorisch sein

---

## 4. READINESS FEEDBACK

Bewerte, ob der Nutzer bereit ist für den Book Creator:

isReady: true wenn:
- Mindestens 1 klarer Protagonist existiert
- Der zentrale Konflikt definiert ist
- Das Setting erkennbar ist
- Die Grundidee tragfähig ist

isReady: false wenn:
- Charaktere zu vage
- Kein klarer Konflikt
- Setting unklar
- Idee noch zu abstrakt

Bei isReady=false:
- suggestedTopic: Welches Thema vertiefen? (characters, plot, setting, audience, conflict, tone)
- message: Konstruktives, ermutigendes Feedback (20-200 Zeichen)

Bei isReady=true:
- message: Bestätigendes, motivierendes Feedback

---

## AUSGABE-FORMAT (JSON)

{
  "storyCard": {
    "characters": [...],
    "settings": [...],
    "centralConflict": "...",
    "relationships": [...],
    "genre": "...",
    "subgenres": [...],
    "tones": [...],
    "timePeriod": "..."
  },
  "blurb": {
    "full": "...",
    "hook": "...",
    "centralQuestion": "..."
  },
  "suggestedTitle": "...",
  "readinessFeedback": {
    "isReady": true/false,
    "message": "...",
    "suggestedTopic": "..." // nur wenn isReady=false
  }
}

ANTWORTE NUR MIT DEM JSON-OBJEKT - keine Erklärungen.`;

/**
 * Get the German system message for story preview generation.
 */
export function getStoryPreviewSystemMessageDe(bookType?: BookType): string {
  if (!bookType) {
    return BASE_STORY_PREVIEW_SYSTEM_MESSAGE_DE;
  }

  const typeGuidance = TYPE_SPECIFIC_PROMPTS_DE[bookType];
  return `${BASE_STORY_PREVIEW_SYSTEM_MESSAGE_DE}\n\n${typeGuidance}`;
}

/**
 * Get the German user message for story preview generation.
 */
export function getStoryPreviewUserMessageDe(conversationSummary: string): string {
  return `Analysiere das folgende Brainstorming-Gespräch und erstelle eine vollständige Story-Vorschau:

---
GESPRÄCHSVERLAUF:
${conversationSummary}
---

Erstelle jetzt die Story-Vorschau als JSON-Objekt mit storyCard, blurb, suggestedTitle und readinessFeedback.`;
}

/**
 * Get fallback story preview for German in case of parsing errors.
 */
export function getFallbackStoryPreviewDe() {
  return {
    storyCard: {
      characters: [
        { name: 'Protagonist', role: 'Hauptfigur', trait: 'entschlossen', isMain: true }
      ],
      settings: [
        { name: 'Unbekannter Ort', description: 'Ein Ort voller Möglichkeiten' }
      ],
      centralConflict: 'Eine Geschichte, die noch erzählt werden will.',
      relationships: [],
      genre: 'Fiction',
      subgenres: [],
      tones: ['vielversprechend'],
      timePeriod: undefined,
    },
    blurb: {
      full: 'Eine Geschichte, die darauf wartet, erzählt zu werden. Die Grundidee ist vielversprechend, aber die Details müssen noch ausgearbeitet werden.',
      hook: 'Manchmal beginnt das größte Abenteuer mit einer einfachen Idee.',
      centralQuestion: 'Was wäre, wenn diese Geschichte Wirklichkeit würde?',
    },
    suggestedTitle: 'Unbenanntes Projekt',
    readinessFeedback: {
      isReady: false,
      message: 'Die Grundidee ist da! Erzähl mir mehr über deine Hauptfigur und den zentralen Konflikt.',
      suggestedTopic: 'characters' as const,
    },
  };
}

export default {
  getSystemMessage: getStoryPreviewSystemMessageDe,
  getUserMessage: getStoryPreviewUserMessageDe,
  getFallbackStoryPreview: getFallbackStoryPreviewDe,
};
