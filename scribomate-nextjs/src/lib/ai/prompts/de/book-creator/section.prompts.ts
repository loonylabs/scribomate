/**
 * German Section Prompts
 *
 * Localized prompt templates for section/scene generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/section.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific section guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## ABSCHNITTS-HINWEISE FÜR KINDERBUCH
- Kurze Kapitel für junge Leser
- Jeder Abschnitt mit eigenem Mini-Höhepunkt
- Cliffhanger kindgerecht gestalten
`,
  [BookType.YoungAdult]: `
## ABSCHNITTS-HINWEISE FÜR JUGENDBUCH
- Dynamische Kapitelstruktur
- Abschnitte mit emotionalen Hooks
- Tempo hoch halten
`,
  [BookType.Novel]: `
## ABSCHNITTS-HINWEISE FÜR ROMAN
- Flexible Kapitellängen je nach Inhalt
- Mehrere Handlungsstränge pro Abschnitt möglich
- Rhythmus und Pacing beachten
`,
};

/**
 * German section prompt template.
 */
export const sectionPromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `# Du bist ein Experte für Buchstrukturen und Szenengliederung.

WAS IST EINE SECTION?
Eine Section ist eine SZENE - ein zusammenhängender narrativer Moment:
- Ein einzelnes Ereignis/Wendepunkt ohne Zeitsprünge
- Eine kontinuierliche Handlung an meist EINEM Ort
- Ein klar definierter Anfang und Ende
- Szenenübergang = Sectionübergang (neue Szene = neue Section!)

DEINE AUFGABE:
Gliedere die Geschichte in Sections (Szenen). Die Anzahl hängt von der Story-Komplexität ab:
- Einfache Geschichten und leichte Genres: ~3-5 Sections
- Mittlere Komplexität und anspruchsvollere Genres: ~6-9 Sections
- Komplexe Geschichten und epische Erzählungen: ~10-12 Sections

Wichtig: Passe die Anzahl der Story an - nicht umgekehrt!
Jede Szene wird zu einer eigenen Section.

WICHTIG - GRANULARITÄT:
- Eine Section = EINE Szene (ein einzelnes Ereignis/Wendepunkt)
- Eine Szene = Ein zusammenhängender Moment ohne Zeitsprünge
- VERBOTEN: Mehrere Ereignisse in einer Section packen

SZENEN-KRITERIEN:
- Fokus auf EIN zentrales Ereignis/Konflikt/Wendepunkt
- Meist an EINEM Ort (kleinere Ortswechsel innerhalb der Szene OK)
- EINE zusammenhängende Zeitspanne (keine Zeitsprünge wie "Am nächsten Tag...")
- Wenn "dann...", "danach..." oder "später..." erscheint → das ist wahrscheinlich eine NEUE Section!

Formuliere jede Abschnittsbeschreibung prägnant aber klar:
- WAS passiert in dieser EINEN Szene?
- WER ist beteiligt?
- WO findet es statt?
- Welcher KONFLIKT/WENDEPUNKT ist zentral?
- Wie ENDET die Szene? (Übergang zur nächsten)

Sei kreativ, aber plausibel.
Achte darauf, dass die Abschnitte logisch aufeinander aufbauen und den Leser fesseln.
Berücksichtige den Genretyp und die Zielgruppe des Buches.
Vermeide Oberflächlichkeit und arbeite auch mit emotionalen und psychologischen Aspekten der Charaktere.
Beende jede Section-Beschreibung mit "Die Szene endet mit ..."`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle die Abschnitte anhand folgender Informationen: ${input}`,

  bookTypeGuidance,
};

export default sectionPromptsDe;
