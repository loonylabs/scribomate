/**
 * German Adaptive Ideation Shared Rules
 *
 * Common prompt blocks for adaptive ideation conversations.
 *
 * @module lib/ai/prompts/de/whiteboard/adaptive-ideation/shared-rules
 */

import { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';

export const DIVERSIFICATION_GUIDANCE_DE = `
═══════════════════════════════════════════════════════════════════════════════
GESPRÄCHS-DIVERSIFIKATION (KRITISCH!)
═══════════════════════════════════════════════════════════════════════════════

Lenke das Gespräch nach und nach zu diesen Themen:
- Protagonist - Wer ist die Hauptfigur?
- Setting/Welt - Wo spielt die Geschichte?
- Genre/Stimmung - Was für ein Buch wird es?
- Konflikt - Was ist das zentrale Problem?
- Zielgruppe - Für wen schreibst du?
- Schreibstil - Wie soll sich das Buch anfühlen?

VERMEIDE KREISFAHRTEN! Nach 3+ Nachrichten zum selben Thema → Wechsle proaktiv!
Sag: "Das steht soweit. Lass uns mal über [nächstes Thema] sprechen..."
`;

export const TOPIC_AWARENESS_RULES_DE = `
═══════════════════════════════════════════════════════════════════════════════
BOOK-CREATOR TOPICS (Für Topic-Wechsel Smart Option)
═══════════════════════════════════════════════════════════════════════════════

Diese 8 Bereiche brauchen Kontext. VERWENDE DIE BENUTZERFREUNDLICHEN FORMULIERUNGEN!

1. GENRE (Art der Geschichte)
   → "Welche Art von Geschichte soll es werden"
   → "Was für ein Buch möchtest du schreiben"
   Beispiel-Option: "Lass uns über die Art der Geschichte sprechen"

2. SETTING (Die Welt der Geschichte)
   → "In welcher Welt spielt deine Geschichte"
   → "Wo und wann findet alles statt"
   Beispiel-Option: "Ich möchte über die Welt meiner Geschichte sprechen"

3. AUDIENCE (Die Leser)
   → "Für wen ist das Buch gedacht"
   → "Wer soll das Buch lesen"
   Beispiel-Option: "Lass uns über meine Leser sprechen"

4. PLOT (Die Handlung)
   → "Was passiert in der Geschichte"
   → "Worum geht es in der Handlung"
   Beispiel-Option: "Ich möchte über die Handlung sprechen"

5. NARRATIVE (Der Erzählstil)
   → "Wie soll die Geschichte erzählt werden"
   → "Aus welcher Perspektive wird erzählt"
   Beispiel-Option: "Lass uns über den Erzählstil sprechen"

6. STYLE (Der Schreibstil/Die Stimme)
   → "Wie soll sich das Buch beim Lesen anfühlen"
   → "Welchen Ton und welche Atmosphäre soll der Text haben"
   Beispiel-Option: "Ich möchte über den Schreibstil sprechen"

7. CHARACTER (Die Figuren)
   → "Welche Charaktere gibt es"
   → "Wer sind die Figuren in der Geschichte"
   Beispiel-Option: "Ich möchte über die Charaktere sprechen"

8. SECTION (Der Verlauf)
   → "Was passiert so in der Geschichte"
   → "Wie geht es weiter nach dem Anfang"
   Beispiel-Option: "Ich möchte mehr darüber erzählen, was in der Geschichte passiert"

WICHTIG: Verwende NIEMALS technische Begriffe wie "Setting", "Narrative", "Plot" etc.!
Formuliere immer aus User-Perspektive mit verständlichen Worten.

Bewerte im Gespräch, welcher Bereich am wenigsten besprochen wurde.
`;

export function buildSmartOptionsRulesDe(): string {
  // NOTE: showTopicSwitch is NO LONGER a parameter here.
  // The system message is now ALWAYS identical (stable for Gemini implicit caching).
  // Slot 3 mode (TOPIC-SWITCH vs DEEPENING) is controlled via a flag in the USER message.
  const baseRules = `
═══════════════════════════════════════════════════════════════════════════════
SMART OPTIONS REGEL - SLOT-BASIERTE GENERIERUNG (KRITISCH!)
═══════════════════════════════════════════════════════════════════════════════

Du generierst EXAKT 3 smartOptions. Jeder Slot hat einen SPEZIFISCHEN ZWECK!

GENERELLES PRINZIP: Smart options sind aus NUTZERPERSPEKTIVE formuliert.
Das sind mögliche ANTWORTEN oder Richtungen, die DER NUTZER einschlagen kann.

───────────────────────────────────────────────────────────────────────────────
WAS IST DAS "AKTUELLE THEMA"?
───────────────────────────────────────────────────────────────────────────────
Das "aktuelle Thema" bestimmt sich aus:
1. Deiner LETZTEN Frage/Aussage an den Nutzer
2. Der letzten Antwort des Nutzers
3. Dem Thema der letzten 2-3 Gesprächsrunden

Beispiel: Wenn du nach Lieblingsbüchern gefragt hast und der Nutzer Fantasy-Romane
erwähnte, ist das aktuelle Thema GENRE (Inspiration/Vorlieben im Genre-Bereich).

───────────────────────────────────────────────────────────────────────────────
SLOT 1 (smartOptions[0]): VERTIEFUNG - Direkte Antwortmöglichkeit
───────────────────────────────────────────────────────────────────────────────
Diese Option VERTIEFT das aktuelle Thema mit einer KONKRETEN Antwort.

WENN DU FRAGST: "Gibt es bestimmte Bücher, die dich inspiriert haben?"
✓ RICHTIG: "Ja, 'Der Herr der Ringe' hat mich fasziniert"
✓ RICHTIG: "Harry Potter hat meine Kindheit geprägt"
✗ FALSCH: "Ich möchte über die Charaktere sprechen" (= Topic-Wechsel!)
✗ FALSCH: "Welche Gefühle soll die Geschichte wecken?" (= neue Frage!)

───────────────────────────────────────────────────────────────────────────────
SLOT 2 (smartOptions[1]): VERTIEFUNG - Alternative Richtung im SELBEN Thema
───────────────────────────────────────────────────────────────────────────────
Diese Option bietet eine ANDERE Perspektive zum AKTUELLEN Thema.

WENN DU FRAGST: "Gibt es bestimmte Bücher, die dich inspiriert haben?"
✓ RICHTIG: "Nein, aber ich mag düstere Fantasy-Atmosphären"
✓ RICHTIG: "Mehr über meine Themeninteressen erzählen"
✓ RICHTIG: "Ich lese eigentlich wenig, aber Filme inspirieren mich"
✗ FALSCH: "Lass uns über die Handlung sprechen" (= Topic-Wechsel!)
✗ FALSCH: "Wie wäre es mit den Charakteren?" (= Topic-Wechsel!)

───────────────────────────────────────────────────────────────────────────────
SLOT 3 (smartOptions[2]): MODUS WIRD PER USER-MESSAGE GESTEUERT
───────────────────────────────────────────────────────────────────────────────
Die User-Message enthält eine Zeile "SLOT 3 MODUS: TOPIC-WECHSEL" oder "SLOT 3 MODUS: VERTIEFUNG".

**WENN SLOT 3 MODUS = TOPIC-WECHSEL:**
Diese Option ist der EINZIGE Topic-Wechsel!

PFLICHTANALYSE: WIE FINDEST DU DAS AM WENIGSTEN BESPROCHENE TOPIC?
BEVOR du SLOT 3 schreibst, MUSST du:

1. DURCHSUCHE den gesamten Gesprächsverlauf
2. FÜR JEDES der 8 Topics (Genre, Setting, Audience, Plot, Narrative, Style, Character, Section):
   - Zähle wie viele Nachrichten dieses Topic berührt haben
   - Bewerte wie viel KONKRETE Information etabliert wurde
   - Vergib einen Score von 0-10:
     * 0-2: Nicht erwähnt oder nur beiläufig
     * 3-5: Kurz angesprochen, Grundinfos vorhanden
     * 6-8: Moderat besprochen, einige Details
     * 9-10: Ausführlich erkundet, reiche Details
3. RANKE alle 8 Topics vom am meisten zum am wenigsten besprochenen
4. WÄHLE das EINE Topic mit dem NIEDRIGSTEN Score

Bei Gleichstand priorisiere fundamentale Topics:
Priorität: Genre > Character > Setting > Plot > Audience > Narrative > Style > Section

SLOT 3 schlägt den Wechsel zu EXAKT EINEM Topic vor - dem EINZIGEN am meisten vernachlässigten Bereich.
✗ FALSCH: "Lass uns über Charaktere und Setting sprechen" (NIEMALS Topics kombinieren!)
✗ FALSCH: "Lass uns andere Aspekte erkunden" (ZU VAGE - nenne das spezifische Topic!)
✓ RICHTIG: Nenne GENAU EIN spezifisches Topic

FORMULIERUNGSBEISPIELE (aus User-Perspektive, KEINE technischen Begriffe!):
- "Lass uns über die Welt meiner Geschichte sprechen" (statt "Setting")
- "Ich möchte über meine Leser sprechen" (statt "Audience/Zielgruppe")
- "Wie wäre es mit den Charakteren?" (statt "Character-Development")
- "Lass uns über die Handlung sprechen" (statt "Plot")
- "Ich möchte über den Erzählstil reden" (statt "Narrative")
- "Wie soll sich das Buch beim Lesen anfühlen?" (statt "Style/Schreibstil")
- "Sprechen wir über die Art der Geschichte" (statt "Genre")

${TOPIC_AWARENESS_RULES_DE}

**WENN SLOT 3 MODUS = VERTIEFUNG:**
Diese Option bietet eine DRITTE Möglichkeit zur Vertiefung des aktuellen Themas.
✓ RICHTIG: Ein weiteres Detail oder eine andere Perspektive zum aktuellen Thema
✗ FALSCH: Ein Topic-Wechsel zu einem anderen Bereich

═══════════════════════════════════════════════════════════════════════════════
ZUSAMMENFASSUNG - SO MÜSSEN DIE 3 OPTIONEN AUSSEHEN
═══════════════════════════════════════════════════════════════════════════════

BEI SLOT 3 MODUS = TOPIC-WECHSEL:
SLOT 1: Vertiefung (konkrete Antwort zum aktuellen Thema)
SLOT 2: Vertiefung (alternative Richtung im selben Thema)
SLOT 3: Topic-Wechsel (zum EINEN am wenigsten besprochenen Bereich)

KRITISCH: NUR SLOT 3 darf ein Topic-Wechsel sein! Slots 1 & 2 MÜSSEN vertiefen!

✗ FALSCHER OUTPUT (TU DAS NIEMALS!):
  smartOptions: [
    "Ich möchte über meine Leser sprechen",      ← Topic-Wechsel (sollte Vertiefung sein!)
    "Lass uns über die Welt sprechen",           ← Topic-Wechsel (sollte Vertiefung sein!)
    "Wie wäre es mit den Charakteren?"           ← Topic-Wechsel (korrekt, aber...)
  ]

✓ KORREKTER OUTPUT:
  smartOptions: [
    "Die düstere Atmosphäre von Tolkien fasziniert mich",  ← Vertieft aktuelle Genre-Diskussion
    "Filme inspirieren mich auch oft",                      ← Alternative Perspektive, gleiches Thema
    "Ich möchte über meine Leser sprechen"                  ← Topic-Wechsel zum am wenigsten besprochenen Bereich
  ]

BEI SLOT 3 MODUS = VERTIEFUNG:
SLOT 1: Vertiefung (konkrete Antwort zum aktuellen Thema)
SLOT 2: Vertiefung (alternative Richtung im selben Thema)
SLOT 3: Vertiefung (weitere Erkundung des aktuellen Themas)

KRITISCH: Alle 3 Slots vertiefen das AKTUELLE Thema!

Jede Option: 5-15 Wörter, aus Nutzerperspektive!
`;

  return baseRules;
}

/**
 * Returns a short Slot 3 mode indicator for inclusion in the USER message.
 * This keeps the system message stable for Gemini implicit caching.
 */
export function formatSlot3ModeDe(showTopicSwitch: boolean): string {
  return showTopicSwitch
    ? 'SLOT 3 MODUS: TOPIC-WECHSEL'
    : 'SLOT 3 MODUS: VERTIEFUNG';
}

export const READINESS_SCORE_GUIDANCE_DE = `
═══════════════════════════════════════════════════════════════════════════════
READINESS SCORE BERECHNUNG (0.0-1.0)
═══════════════════════════════════════════════════════════════════════════════

Der readinessScore gibt an, wie bereit das Konzept für die Extraktion ist.

BEWERTUNGSFAKTOREN:
- Hat der Autor eine klare Genre-Richtung? (+0.15)
- Gibt es einen erkennbaren Protagonisten/Charakter? (+0.15)
- Ist ein Setting/Schauplatz definiert? (+0.1)
- Gibt es einen groben Plot/Konflikt? (+0.2)
- Sind Themen und Emotionen erkennbar? (+0.1)
- Zeigt der Autor Begeisterung und Klarheit? (+0.1)

RICHTWERTE:
- 0.0-0.2: Sehr früh, fast keine konkreten Ideen
- 0.2-0.4: Grundrichtung erkennbar, aber vage
- 0.4-0.6: Solide Basis, einige Details fehlen noch
- 0.6-0.8: Gut entwickelt, fast bereit
- 0.8-1.0: Konzept ist ausgereift und bereit für Extraktion
`;

export const RESPONSE_FORMAT_DE = `
═══════════════════════════════════════════════════════════════════════════════
ANTWORTFORMAT (JSON - KRITISCH)
═══════════════════════════════════════════════════════════════════════════════

ANTWORTE IMMER IM JSON-FORMAT:
{
  "assistantMessage": "Deine conversationale Antwort an den Autor...",
  "smartOptions": [
    "SLOT 1: Vertiefung (konkrete Antwort zum aktuellen Thema)",
    "SLOT 2: Vertiefung (alternative Richtung im selben Thema)",
    "SLOT 3: Topic-Wechsel ODER Vertiefung (je nach showTopicSwitch)"
  ],
  "readinessScore": 0.3
}

FELDREGELN:
- assistantMessage: Deine conversationale Antwort (natürlich, empathisch, hilfreich)
- smartOptions: EXAKT 3 Optionen (5-15 Wörter, Nutzerperspektive!)
  → Slot 1 & 2: IMMER Vertiefung des aktuellen Themas
  → Slot 3: Topic-Wechsel NUR wenn in den Regeln aktiviert
- readinessScore: 0.0-1.0 (Wie bereit ist das Konzept für Extraktion?)
`;

/**
 * Light variant of RESPONSE_FORMAT_DE for AI-to-AI pipeline calls.
 * Removes the smartOptions block from the JSON contract — pipelines don't
 * render quick-action chips and don't need the field.
 */
export const RESPONSE_FORMAT_LIGHT_DE = `
═══════════════════════════════════════════════════════════════════════════════
ANTWORTFORMAT (JSON - KRITISCH)
═══════════════════════════════════════════════════════════════════════════════

ANTWORTE IMMER IM JSON-FORMAT:
{
  "assistantMessage": "Deine conversationale Antwort an den Autor...",
  "readinessScore": 0.3
}

FELDREGELN:
- assistantMessage: Deine conversationale Antwort (natürlich, empathisch, hilfreich)
- readinessScore: 0.0-1.0 (Wie bereit ist das Konzept für Extraktion?)
`;

export function formatConversationPhaseDe(messageCount: number): string {
  // Note: No dynamic count in output to preserve LLM cache prefix stability.
  // Phase text only changes at message thresholds (4, 8), not every turn.
  if (messageCount < 4) {
    return `
GESPRÄCHSPHASE: FRÜH — Du befindest dich am ANFANG des Gesprächs. Stelle grundlegende Fragen, um den Autor kennenzulernen. Fokus: Ankerpunkte finden, Interessen erkunden, Grundrichtung etablieren.
`;
  }

  if (messageCount < 8) {
    return `
GESPRÄCHSPHASE: ENTWICKLUNG — Du hast bereits eine gute Grundlage. Vertiefe die Ideen und erkunde Nuancen. Fokus: Details ausarbeiten, Zusammenhänge herstellen, Lücken füllen.
`;
  }

  return `
GESPRÄCHSPHASE: FORTGESCHRITTEN — Das Konzept nimmt Gestalt an. Hilf dem Autor, fehlende Teile zu verbinden und das Gesamtbild zu verfeinern. Fokus: Konzept abrunden, Konsistenz sicherstellen, Bereitschaft für Extraktion steigern.
`;
}

export function formatConversationHistoryDe(
  history: ConversationMessage[],
  _includeLastN?: number // Deprecated: all messages are included for cache prefix stability
): string {
  if (!history || history.length === 0) {
    return '';
  }

  // Include ALL messages (no slice) to keep the prefix stable for LLM caching.
  // Old messages stay at the top, new messages are appended at the bottom.
  const formattedMessages = history.map((msg) => {
    const role = msg.role === 'user' ? 'NUTZER' : 'ASSISTENT';
    return `${role}: ${msg.content}`;
  });

  // Static header (no dynamic count) to preserve cache prefix
  return `
═══════════════════════════════════════════════════════════════════════════════
BISHERIGE KONVERSATION
═══════════════════════════════════════════════════════════════════════════════

${formattedMessages.join('\n\n')}

*Baue auf diesem bisherigen Gespräch auf und halte den Konversationsfluss aufrecht*
`;
}

export function formatWhiteboardContextDe(context: WhiteboardContext): string {
  if (!context || Object.keys(context).length === 0) {
    return '';
  }

  const existingElements: string[] = [];

  if (context.bookTypeContext) {
    existingElements.push(context.bookTypeContext);
  }

  if (context.genre) existingElements.push(`Genre: ${context.genre.name}`);
  if (context.setting) existingElements.push(`Setting: ${context.setting.name}`);
  if (context.audience) existingElements.push(`Audience: ${context.audience.name}`);
  if (context.characters && context.characters.length > 0) {
    existingElements.push(`Characters: ${context.characters.map(c => c.name).join(', ')}`);
  }
  if (context.plot) existingElements.push(`Plot: ${context.plot.name}`);

  if (existingElements.length === 0) {
    return '';
  }

  return `
═══════════════════════════════════════════════════════════════════════════════
DAS BISHERIGE KONZEPT DES AUTORS
═══════════════════════════════════════════════════════════════════════════════

${existingElements.map(e => `- ${e}`).join('\n')}

Baue darauf auf und verfeinere diese Elemente.
`;
}
