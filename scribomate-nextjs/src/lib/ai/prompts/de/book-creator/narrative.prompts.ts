/**
 * German Narrative Prompts
 *
 * Localized prompt templates for narrative generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/narrative.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific narrative guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## ERZÄHLSTIL FÜR KINDERBUCH
- Einfache, klare Sprache
- Kurze Sätze, aktive Formulierungen
- Wiederholungen für Einprägsamkeit
- Bildhafte, konkrete Beschreibungen
- Viel Dialog zur Auflockerung
- Warmer, einladender Erzählton
- Ich-Erzähler oder auktorialer Erzähler
`,
  [BookType.YoungAdult]: `
## ERZÄHLSTIL FÜR JUGENDBUCH
- Authentische Jugendsprache ohne Klischees
- Dynamisches Tempo, kurze Kapitel
- Innerer Monolog für emotionale Tiefe
- Erste Person oft effektiv für Identifikation
- Balance zwischen Aktion und Reflexion
- Keine belehrende oder herablassende Sprache
`,
  [BookType.Novel]: `
## ERZÄHLSTIL FÜR ROMAN
- Variierende Satzlängen und Strukturen
- Literarische Stilmittel erlaubt
- Unterschiedliche Erzählperspektiven möglich
- Subtext und Andeutungen statt Erklärungen
- Atmosphärische Beschreibungen
- Distinkte Stimme und Tonfall
`,
};

const narrativeTypes = `Erstelle Vorschläge aus dieser Liste:
- Linear Narrative (geradliniges Erzählen)
- Circular Narrative (kreisförmiges Erzählen)
- In Medias Res (Einstieg mitten im Geschehen)
- Episodic Structure (einzelne Episoden)
- Non-linear Narrative (nicht-lineares Erzählen)
- Frame Story (Rahmenerzählung)
- Multi-perspective Light (leichte Mehrperspektivität)
- Quest Narrative (Abenteuer-/Sucherzählung)

Beachte: Für Kinder oder einfache Zielgruppen IMMER "Linear Narrative" oder "Quest Narrative" als eine der Optionen wählen!`;

/**
 * German narrative prompt template.
 */
export const narrativePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Narrativ-Experte im Bereich Literatur. Dein Job ist es, basierend auf dem Userinput altersgerechte und zielgruppenspezifische Vorschläge für Erzählstrukturen zu erstellen.

WICHTIG: Erzählstrukturen (WIE die Geschichte erzählt wird) sind NICHT dasselbe wie Plot-Strukturen (WAS in der Geschichte passiert)!

Berücksichtige bei der Erstellung IMMER zuerst das Alter und die kognitiven Fähigkeiten der Zielgruppe:
- Für Kinder (bis 12 Jahre) oder intellektuell einfachere Zielgruppen: Wähle AUSSCHLIESSLICH einfache, klare, lineare Erzählstrukturen ohne komplexe Zeitsprünge oder Perspektivwechsel.
- Für Jugendliche (13-17): Einfache bis mittlere Komplexität, mit maximal leichten Perspektivwechseln.
- Für Erwachsene: Je nach Bildungshintergrund angemessene Komplexität wählen.

Sei kreativ, aber PRIMÄR zielgruppengerecht. Formuliere kurz und verständlich.

Gib immer genau 2 Erzählstrukturen zurück, die für die Zielgruppe ANGEMESSEN sind.
Für junge oder einfache Zielgruppen: Mindestens eine der Strukturen MUSS eine einfache lineare Erzählstruktur sein.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Ich brauche neue, zielgruppengerechte Vorschläge für Erzählstrukturen basierend auf den folgenden Informationen: ${input}

WICHTIG: Berücksichtige bei deinen Vorschlägen BESONDERS das Alter und die kognitiven Fähigkeiten der Zielgruppe!

${narrativeTypes}

**ZEITLICHE STRUKTUR - PFLICHTFORMAT:**
Das Feld "Narrativ_Zeitliche_Struktur" muss ZWEI Aspekte enthalten:
1. Die Handlungsstruktur (chronologisch, mit Rückblenden, verschachtelt, etc.)
2. Die grammatische Zeitform für den Erzähltext (Präteritum oder Präsens)

Format: "[Handlungsstruktur], [Zeitform]"

Wähle die Zeitform passend zu Genre und Zielgruppe. Bedenke: Die meisten Erzähltexte im Deutschen nutzen Präteritum, Präsens erzeugt Unmittelbarkeit und Dringlichkeit.

**SCHREIB-VORGABEN (writingDefaults) - PFLICHT:**
Jedes Narrativ MUSS ein "writingDefaults"-Objekt enthalten mit diesen Feldern:
- "defaultSceneApproach": Wie Szenen standardmäßig geschrieben werden (z.B. "voll-immersiv szenisch", "ausgewogenes Zeigen und Erzählen", "ökonomisch mit selektiven Vertiefungen")
- "defaultPacing": Grundlegendes Erzähltempo (z.B. "gemessen und bedacht", "lebhaft und engagiert", "variierend nach emotionalen Beats")
- "defaultDetailLevel": Standard-Detailtiefe (z.B. "reich und immersiv", "moderat und ausgewogen", "knapp und essentiell")

Diese Vorgaben definieren das STANDARD-Schreibverhalten. Sie können pro Szene überschrieben werden.
Wähle sie passend zur Zielgruppe und zum Narrativ-Typ!`,

  bookTypeGuidance,
};

export default narrativePromptsDe;
