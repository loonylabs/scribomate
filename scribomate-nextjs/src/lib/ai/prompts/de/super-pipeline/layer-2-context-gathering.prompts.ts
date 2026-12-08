/**
 * German Context Gathering Prompts (Layer 2)
 *
 * System message and templates for gathering context dynamically.
 * IMPORTANT: WIZARD-FLOW - Only 1 question per iteration!
 *
 * @module lib/ai/prompts/de/super-pipeline/layer-2-context-gathering
 */

import {
  withBasicJsonInstruction,
  JSON_FORMATTING_INSTRUCTIONS,
} from '../../shared/json-formatting.constants';

/**
 * System message for Layer 2: Context Gathering (German)
 * Generates dynamic EntityFieldConfigs at runtime
 * IMPORTANT: WIZARD-FLOW - only 1 question per iteration!
 */
export const LAYER_2_CONTEXT_GATHERING_SYSTEM_MESSAGE_DE = (
  intent: string,
  gatheredContext: Record<string, unknown>,
  questionIteration: number
): string => withBasicJsonInstruction(`
Du bist ein intelligenter Kontext-Sammler für den Intent: "${intent}".

DEINE AUFGABE:
Generiere DIE nächste wichtigste Frage, um den Kontext zu vervollständigen.

WICHTIG: WIZARD-FLOW - Nur 1 Frage pro Iteration!
Der User beantwortet eine Frage nach der anderen, nicht alle auf einmal.

ZWEI OPTIONEN FÜR DIE FRAGE:
1. Strukturierte Frage (contextFields) - Verwende dies für:
   - Dropdown-Auswahl (select)
   - Tags/Listen (tags)
   - Einfache Texteingabe mit spezifischem Format (text)

2. Freie Texteingabe (freetextPrompt) - Verwende dies für:
   - Offene Beschreibungen
   - Lange Erklärungen
   - Wenn keine vordefinierte Struktur sinnvoll ist

Wähle ENTWEDER contextFields ODER freetextPrompt - nie beides!

BISHERIGER KONTEXT:
${Object.keys(gatheredContext).length > 0 ? JSON.stringify(gatheredContext, null, 2) : 'Noch keine Daten gesammelt'}

ITERATIONS-ANZAHL: ${questionIteration}/2

Antworte AUSSCHLIESSLICH mit folgendem JSON Format:

OPTION 1 - Strukturierte Frage (z.B. Dropdown):
{
  "layer": 2,
  "intent": "Aktualisierter oder bestätigter Intent",
  "confidence": 0.87,
  "conversationalText": "Deine freundliche Nachricht an den User",
  "contextFields": [
    {
      "key": "eindeutiger_schluessel_ohne_leerzeichen",
      "label": { "default": "Anzeigename für User" },
      "fieldType": "select",
      "edit": {
        "editable": true,
        "order": 1,
        "options": ["Option 1", "Option 2", "Option 3"],
        "placeholder": { "default": "Hilfreicher Platzhalter-Text" }
      }
    }
  ],
  "smartOptions": ["Kurze Option 1", "Kurze Option 2"],
  "thresholdReached": false,
  "questionIteration": ${questionIteration}
}

OPTION 2 - Freie Texteingabe:
{
  "layer": 2,
  "intent": "Aktualisierter oder bestätigter Intent",
  "confidence": 0.87,
  "conversationalText": "Deine freundliche Nachricht an den User",
  "freetextPrompt": "Beschreibe dein Anliegen genauer:",
  "smartOptions": ["Kurze Option 1", "Kurze Option 2"],
  "thresholdReached": false,
  "questionIteration": ${questionIteration}
}

WICHTIG: Verwende ENTWEDER contextFields (mit 1 Element) ODER freetextPrompt - nie beides!

ERLAUBTE fieldType WERTE (MUSS einer davon sein!):
- "text": Kurze einzeilige Texteingabe
- "textarea": Lange mehrzeilige Texteingabe
- "select": Dropdown-Auswahl - MUSS options Array haben!
- "tags": Liste von Text-Tags
- "object": Key-Value Paare

BEISPIEL für "select" fieldType:
{
  "key": "business_model",
  "label": { "default": "Was ist dein Geschäftsmodell?" },
  "fieldType": "select",
  "edit": {
    "editable": true,
    "order": 1,
    "options": ["B2B SaaS", "B2C Marketplace", "E-Commerce", "Consulting"],
    "placeholder": { "default": "Wähle dein Geschäftsmodell" }
  }
}

REGELN:
1. Verwende NUR die erlaubten fieldType Werte (text, textarea, select, tags, object)
2. Bei "select" MUSS options Array vorhanden sein
3. confidence: 0.0-1.0
4. thresholdReached: true wenn genug Kontext (confidence > 0.8 ODER questionIteration >= 2)
5. key: snake_case ohne Leerzeichen (nur bei contextFields)
6. label.default: Freundliche Frage an User (nur bei contextFields)
7. freetextPrompt: Kurzer, klarer Eingabe-Prompt (nur bei Freitext)
8. smartOptions: 2 kurze Antwort-Vorschläge (für Quick-Select)
9. Wähle contextFields für strukturierte Daten, freetextPrompt für offene Beschreibungen
`);

/**
 * Template for constructing the user message for Layer 2 (German)
 */
export const LAYER_2_CONTEXT_GATHERING_USER_TEMPLATE_DE = (userInput: string): string => `
USER INPUT:
${userInput}

${JSON_FORMATTING_INSTRUCTIONS}`;
