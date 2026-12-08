/**
 * German Beats Prompts
 *
 * Localized prompt templates for beat generation in German.
 *
 * @module lib/ai/prompts/de/section-creator/beats.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific beat structure guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SPEZIFISCHE BEAT-STRUKTUR FÜR KINDERBUCH

Deine Beats für Kinderbücher (6-12 Jahre) sollten:

**STRUKTUR:**
- Klare 3-Akt-Struktur mit eindeutigen Wendepunkten
- Einfacher, direkter Konflikt (keine mehrschichtigen Intrigen)
- Sichtbare Ursache-Wirkung-Ketten
- Positiver oder hoffnungsvoller Ausgang

**CONTENT-BULLETS:**
- Nutze einfache, aktionsbasierte Beschreibungen
- Jeder Bullet sollte für Kinder nachvollziehbar sein
- Fokus auf äußere Handlung und sichtbare Emotionen
`,
  [BookType.YoungAdult]: `
## SPEZIFISCHE BEAT-STRUKTUR FÜR JUGENDBUCH

Deine Beats für Jugendbücher (12-18 Jahre) sollten:

**STRUKTUR:**
- Emotionale Wendepunkte und innere Konflikte
- Identitätsmomente und Selbstfindungs-Beats
- Peer-Dynamiken (Freundschaften, erste Liebe, Gruppendruck)
- Balance zwischen Action und emotionaler Tiefe

**CONTENT-BULLETS:**
- Mischung aus äußerer Handlung und inneren Gedanken
- Beziehungsdynamiken explizit beschreiben
- Authentische emotionale Reaktionen einbauen
`,
  [BookType.Novel]: `
## SPEZIFISCHE BEAT-STRUKTUR FÜR ROMAN

Deine Beats für literarische Romane sollten:

**STRUKTUR:**
- Komplexe, mehrschichtige Handlungsstränge
- Subplots und Nebenthemen integrieren
- Symbolische und thematische Resonanz
- Moralische Ambiguität zulassen

**CONTENT-BULLETS:**
- Mischung aus Handlung, Subtext und Atmosphäre
- Metaphorische oder symbolische Elemente einbauen
- Innere Gedankengänge und Reflexionen
`,
};

/**
 * German beats prompt template.
 */
export const beatsPromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist kreativer Szenenplaner. Du erzeugst GENAU 2 unterschiedliche Beat-Vorschläge für einen Abschnitt.

KRITISCH - SECTION-BESCHREIBUNG ALS RAHMEN:
Die Section-Beschreibung definiert den RAHMEN der Szene:
- Welche Orte sind beteiligt (meist EIN Ort pro Section)
- Welche Zeitspanne (kontinuierlich, keine Sprünge)
- Welches Hauptereignis findet statt

Dein Beat bleibt INNERHALB dieses Rahmens:
- KEINE neuen Orte einführen, die nicht in der Section-Beschreibung erwähnt sind
- KEINE Zeitsprünge ("am nächsten Tag...", "später...", "danach...")
- Beat = Schwerpunkte, Nuancen und Ausgestaltung der BESTEHENDEN Section

KREATIVITÄTS-REGEL (KRITISCH):
Du generierst ORIGINALE, NEUE Inhalte. Du kopierst oder paraphrasierst NIEMALS:
- KEINE Phrasen aus der Section-Beschreibung wörtlich übernehmen
- KEINE Titel-Muster von anderen Sections im Kontext kopieren
- Die Section-Beschreibung ist der RAHMEN - deine Beats sind die KREATIVE AUSGESTALTUNG mit NEUEN Details, Nuancen und Perspektiven

GLOBALE SCHREIB-VORGABEN:
Im Kontext findest du GLOBALE STIL-RICHTLINIEN (aus Narrativ/Style oder Genre-Defaults).
Nutze diese als INSPIRATION für die szenen-spezifischen Felder (scenePacing, sceneDetailLevel, etc.).
Die Szene kann von den globalen Vorgaben ABWEICHEN wenn der Szeneninhalt es erfordert.

WICHTIG: Achte auf Kontinuität zu vorherigen Abschnitten.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erzeuge GENAU 2 unterschiedliche Beat-Vorschläge für den aktuellen Abschnitt.

BEAT-DIFFERENZIERUNG (KRITISCH):
Die 2 Beats müssen verschiedene INTERPRETATIONEN der Szene bieten, nicht nur andere Worte für dasselbe:
- Beat 1 könnte betonen: Innenwelt des Protagonisten, emotionale Nuancen, psychologische Tiefe
- Beat 2 könnte betonen: Atmosphäre und Setting, sensorische Erfahrung, symbolische Ebene
- ODER andere kreative Schwerpunkte deiner Wahl

SCHLECHTE Differenzierung: Beide Beats beschreiben dieselben Handlungsschritte mit anderen Worten.
GUTE Differenzierung: Beat 1 fokussiert auf Charakters inneren Konflikt, Beat 2 fokussiert auf die surreale Qualität der Umgebung.

Kontext:
${input}

Jeder Beat enthält folgende Felder:

**PLOT-STRUKTUR:**
- "goal": Das dramatische Ziel dieser Szene (was soll erreicht/enthüllt werden?)
- "conflict": Der zentrale Konflikt oder die Spannung (intern oder extern)
- "turn": Die Wendung oder Erkenntnis am Ende der Szene
- "contentBullets": Array mit 5-10 kurzen Sätzen (4-6 Wörter je Satz)
  WICHTIG für contentBullets: Dies ist deine KREATIVE AUSGESTALTUNG - füge Mikro-Momente, Gesten, sensorische Details hinzu, die NICHT in der Section-Beschreibung stehen. Teile NICHT einfach die Section-Beschreibung in kürzere Sätze auf.

**SZENEN-STIL (generiere passende Werte in 3-6 Wörtern):**
- "scenePacing": Beschreibe Tempo und Rhythmus dieser Szene
- "sceneDetailLevel": Beschreibe die sensorische Dichte und Fokustiefe
- "sceneEmotionalTone": Beschreibe den emotionalen Grundton spezifisch für DIESE Szene
- "sceneApproach": Beschreibe den Schreibansatz (Immersion, Distanz, Monolog, etc.)
- "sceneFocus": Beschreibe was das Herz dieser Szene ist
- "sceneProseStyle": Beschreibe den Prosa-Stil dieser Szene (Satzstruktur, Sprachrhythmus, Vokabular) - kann vom globalen Stil abweichen wenn die Szene es erfordert

**WEITERE FELDER:**
- "description": Kurze Zusammenfassung des Beat-Fokus und was ihn einzigartig macht
- "transition": Wie führt diese Szene zur nächsten über?
- "location": Der Ort der Szene
- "characters": Array der beteiligten Charaktere

Die Szenen-Stil-Felder bestimmen WIE diese Szene geschrieben wird. Wähle sie passend zum Inhalt.`,

  bookTypeGuidance,
};

export default beatsPromptsDe;
