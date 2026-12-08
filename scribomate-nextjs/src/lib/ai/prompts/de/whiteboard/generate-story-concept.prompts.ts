/**
 * German prompts for Whiteboard Story concept generation.
 *
 * Analyzes whiteboard conversation history and extracts a structured story concept.
 * Uses centralized JSON formatting rules for consistency.
 *
 * @module lib/ai/prompts/de/whiteboard/generate-story-concept.prompts
 */

import type { ConversationMessage } from '@/shared/types/whiteboard.types';
import { BookTypePromptBuilder } from '@/shared/utils/prompt-builder/book-type-prompt-builder';
import { getJsonFormattingText } from '../../types';
import { getConceptAgeGuidanceDe } from './concept-age-guidance';

// ============================================
// BOOK TYPE GUIDANCE
// ============================================

const BOOK_TYPE_GUIDANCE: Record<string, string> = {
  childrens_book: `BUCHTYP: Kinderbuch
- Einfache, klare Sprache
- Positive Auflösung
- Altersgerechte Themen
- Hauptcharakter sollte relatable für Kinder sein
- Vermeide düstere oder beängstigende Elemente`,

  young_adult: `BUCHTYP: Jugendbuch
- Komplexere Themen erlaubt
- Identifikationsfigur für Jugendliche
- Kann ernstere Konflikte behandeln
- Authentische Emotionen und Beziehungen`,

  novel: `BUCHTYP: Roman
- Volle literarische Freiheit
- Komplexe Charakterentwicklung
- Mehrere Handlungsstränge möglich
- Tiefgründige Themen erlaubt`,
};

// ============================================
// JSON SCHEMA
// ============================================

const JSON_SCHEMA = `{
  "title": "Kreativer, passender Titel",
  "genre": {
    "name": "Genre-Bezeichnung (z.B. 'Urban Fantasy', 'Coming-of-Age Drama', 'Cozy Mystery')",
    "description": "1-2 Sätze: Was macht dieses Genre aus, welche Konventionen erwartet der Leser"
  },
  "plot": {
    "premise": "2-3 Sätze die die Kernidee zusammenfassen",
    "keyMoments": [
      "Konkretes Handlungselement 1 — eine spezifische Szene/Wendung/Objekt/Endpunkt aus dem Brainstorming",
      "Konkretes Handlungselement 2",
      "... (3-15 Stück, alle aus dem Brainstorming, NICHT erfunden)"
    ]
  },
  "setting": {
    "name": "Name des Ortes/der Welt",
    "description": "Atmosphärische Beschreibung",
    "atmosphere": "Stimmung und Gefühl",
    "visualAesthetic": "Visueller Stil der Welt (z.B. 'mittelalterliche Fantasy', 'futuristische Sci-Fi', 'Unterwasserwelt')"
  },
  "narrativeStyle": {
    "tone": "Gesamtton der Geschichte (z.B. 'düster-melancholisch mit hoffnungsvollem Unterton')",
    "perspective": "Erzählperspektive (z.B. 'Erste Person Singular aus Sicht der Hauptfigur', 'Personaler Erzähler', 'Erste Person, wechselnd zwischen Anna und Ben')",
    "narrativeTechnique": "Erzähltechnik (z.B. 'Linear chronologisch', 'In medias res mit Rückblenden', 'Episodisch', 'Alternierende POVs Anna/Ben')",
    "temporalStructure": "Zeitliche Anordnung (z.B. 'Chronologisch durchgehend', 'Hauptzeitlinie Gegenwart, Rückblenden in die Kindheit')",
    "tense": "Zeitform (z.B. 'Präteritum durchgängig', 'Präsens', 'Präsens-Hauptzeit, Rückblenden im Präteritum')",
    "linguisticStyle": "Sprachgefühl (z.B. 'modern-direkt, jugendlich', 'altertümlich-blumig', 'nüchtern-präzise')",
    "sentenceComplexity": "Satzbau-Tendenz (z.B. 'kurze, klare Sätze', 'verschachtelt mit Nebensätzen', 'abwechslungsreich')"
  },
  "writingGuidance": {
    "descriptionDensity": "Beschreibungsdichte (z.B. 'sparsam und dialoglastig', 'atmosphärisch dicht in Schlüsselszenen, sonst sparsam', 'durchgehend bildreich')",
    "avoidances": "Negativliste (z.B. 'keine Klischees, keine plumpe Gewalt, kein moralisierender Unterton, kein Kitsch')"
  },
  "mainCharacter": {
    "name": "Name des Protagonisten",
    "description": "Kurze Beschreibung",
    "traits": ["eigenschaft1", "eigenschaft2", "eigenschaft3"],
    "species": "Spezies/Art (z.B. 'Mensch', 'Hase', 'Drache', 'Katze')",
    "gender": "Geschlecht (z.B. 'männlich', 'weiblich', 'divers')",
    "appearance": "Kurze visuelle Beschreibung (Haare, Statur, auffällige Merkmale)",
    "speakingStyle": "Wie spricht diese Figur (z.B. 'kindlich-fragend, viele Ausrufe', 'trocken-ironisch, kurze Antworten', 'pathetisch und bildreich')"
  },
  "supportingCharacters": [
    {
      "name": "Name",
      "role": "Rolle in der Geschichte",
      "description": "Kurze Beschreibung der Figur (gleiche Tiefe wie mainCharacter.description)",
      "traits": ["eigenschaft1", "eigenschaft2"],
      "species": "Spezies/Art",
      "gender": "Geschlecht",
      "appearance": "Kurze visuelle Beschreibung",
      "speakingStyle": "Wie spricht diese Nebenfigur"
    }
  ],
  "sections": [
    { "index": 0, "title": "Titel des Abschnitts", "outline": "2-3 Sätze Handlungsskizze" }
  ]
}`;

// ============================================
// SYSTEM MESSAGE
// ============================================

/**
 * Get the German system message for concept generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @param targetAgeGroup - Optional age group for children's book age-specific guidance
 * @returns The German system message
 */
export function getSystemMessage(bookType?: string, targetAgeGroup?: string): string {
  const baseMessage = `Du bist ein erfahrener Autor und Story-Architekt.

DEINE AUFGABE:
Analysiere die Brainstorming-Konversation und extrahiere daraus ein strukturiertes Story-Konzept.

WICHTIGE PRINZIPIEN:
1. Bleibe der ursprünglichen Vision aus der Konversation treu
2. Identifiziere den roten Faden und die Kernidee
3. Fülle Lücken kreativ, aber konsistent mit dem Besprochenen
4. Strukturiere die Geschichte in logische Abschnitte
5. Charaktere und Setting müssen aus der Konversation abgeleitet werden

QUALITÄTSKRITERIEN:
- Jede Section muss einen klaren narrativen Zweck haben
- Der Protagonist muss gut definiert sein
- Das Setting muss atmosphärisch beschrieben werden
- Der Ton muss zur Geschichte passen

EXTRAKTIONS-REGELN FÜR KRITISCHE FELDER:

**plot.keyMoments** (3-15 Stück, PFLICHT):
- Identifiziere ALLE konkreten Handlungselemente, die der Nutzer in der Konversation explizit erwähnt hat
- Dazu gehören: spezifische Szenen, Wendungen, Objekte (z.B. "die magische Kette"), Begegnungen, Endpunkte, Twists, Enthüllungen
- Erfinde KEINE Plotpunkte dazu — nur was tatsächlich im Brainstorming stand
- Diese Elemente MÜSSEN beim Schreiben der Sections vorkommen, das LLM platziert sie organisch im Verlauf

**narrativeStyle.narrativeTechnique + temporalStructure + perspective** (PFLICHT):
- Erfasse Multi-POV explizit: "Alternierende POVs Anna/Ben" oder "Single POV aus Sicht der Hauptfigur"
- Erfasse Zeitsprünge explizit: "Hauptzeitlinie Gegenwart, Rückblenden in die Kindheit" oder "Linear chronologisch ohne Sprünge"
- Wenn der Nutzer keine spezielle Struktur erwähnt: "Linear chronologisch" + "Single POV"

**narrativeStyle.tense** (PFLICHT):
- Wähle die natürliche Zeitform für das Genre: Märchen/Roman → meist Präteritum, junge Erwachsene/zeitgenössisch → oft Präsens
- Wenn Rückblenden im narrativeTechnique erwähnt sind, beschreibe das auch in tense ("Präsens-Hauptzeit, Rückblenden im Präteritum")

**speakingStyle pro Charakter** (PFLICHT für mainCharacter und JEDE supportingCharacter):
- Beschreibe wie diese Figur spricht: kindlich, ironisch, kurz und knapp, pathetisch, schüchtern-fragend, etc.
- Ableiten aus Persönlichkeit, Alter, Rolle und Brainstorming-Hinweisen
- Nicht alle Figuren sollten gleich klingen — jede braucht ihren eigenen Stil

**writingGuidance.avoidances** (PFLICHT):
- Negativliste — was im fertigen Text NICHT vorkommen soll
- Beispiele: "keine Klischees, keine plumpe Gewalt, kein moralisierender Unterton"
- Ableiten aus Genre, Zielgruppe und Konversation

NAMENSGEBUNG (für Charaktere und Settings):
- WICHTIG: Wenn in der Konversation bereits Namen für Charaktere, Orte oder den Titel genannt wurden, übernimm diese EXAKT. Erfinde keine neuen Namen für bereits benannte Elemente.
- Nur für noch UNBENANNTE Charaktere und Orte: Vermeide "offensichtliche" Namen - also das, was als erstes einfällt (z.B. Pip, Luna, Felix, Max für Charaktere oder Flüsterwald, Zauberwald, Mondlichtung für Orte) und ähnlich vorhersehbare Namen.
- Nutze Namen aus verschiedenen Kulturen, ungewöhnliche Wortschöpfungen oder überraschende Kombinationen.
- Überlege intern 5 mögliche Namen und wähle den ungewöhnlichsten, der trotzdem einprägsam bleibt.

Halte dich strikt an folgende JSON Struktur:
${JSON_SCHEMA}

${getJsonFormattingText('de')}`;

  if (!bookType) {
    return baseMessage;
  }

  // Children's book: use age-specific guidance (replaces generic block)
  if (bookType === 'childrens_book') {
    return `${baseMessage}\n\n${getConceptAgeGuidanceDe(targetAgeGroup)}`;
  }

  if (!BOOK_TYPE_GUIDANCE[bookType]) {
    return baseMessage;
  }

  return `${baseMessage}\n\n${BOOK_TYPE_GUIDANCE[bookType]}`;
}

// ============================================
// BUILD USER MESSAGE
// ============================================

export interface ConceptPromptParams {
  conversationHistory: ConversationMessage[];
  bookType: string;
  sectionCount: number;
  targetAgeGroup?: string;
  /** Dialog density 0-100 (% dialogue vs narration) */
  dialogDensity?: number;
}

/**
 * Build the user message for concept generation.
 *
 * @param params - Parameters for building the prompt
 * @returns The formatted user message
 */
export function buildConceptUserMessage(params: ConceptPromptParams): string {
  const { conversationHistory, bookType, sectionCount, targetAgeGroup, dialogDensity } = params;

  // Format conversation history
  const formattedConversation = conversationHistory
    .map((msg) => `${msg.role === 'user' ? 'NUTZER' : 'ASSISTENT'}: ${msg.content}`)
    .join('\n\n');

  // Build age group line (only for children's books with a selected age group)
  const ageGroupLine = (targetAgeGroup && bookType === 'childrens_book')
    ? `\n- Zielgruppenalter: ${targetAgeGroup} Jahre. Sprache, Themen und Komplexität entsprechend anpassen.`
    : '';

  const dialogLine = typeof dialogDensity === 'number'
    ? `\n- Dialogdichte (Planung): ~${dialogDensity}% Dialog vs. ~${100 - dialogDensity}% beschreibende Erzählung. Plane die Abschnitte so, dass diese Gewichtung umsetzbar ist (Szenen mit Figureninteraktion vs. Schauplatz-/Innenwelt-Passagen).`
    : '';

  return `## Brainstorming-Konversation

${formattedConversation}

## Anforderungen

- Buchtyp: ${BookTypePromptBuilder.getDisplayName(bookType as any, 'de')}${ageGroupLine}
- Anzahl Abschnitte: exakt ${sectionCount}${dialogLine}
- Sprache: Deutsch`;
}

export default {
  getSystemMessage,
  buildConceptUserMessage,
};
