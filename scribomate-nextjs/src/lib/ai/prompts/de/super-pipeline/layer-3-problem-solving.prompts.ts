/**
 * German Problem Solving Prompts (Layer 3)
 *
 * System message and templates for specialized problem solving.
 * Two modes: AI_ASKS (AI asks questions) or USER_ASKS (User asks, AI answers)
 *
 * @module lib/ai/prompts/de/super-pipeline/layer-3-problem-solving
 */

import {
  withBasicJsonInstruction,
  JSON_FORMATTING_INSTRUCTIONS,
} from '../../shared/json-formatting.constants';

/**
 * Conversation message for chat history
 */
export interface ConversationMessageDe {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Format conversation history for inclusion in the user message (German)
 * Similar pattern to Whiteboard's formatConversationHistory
 */
export function formatConversationHistoryDe(
  history: ConversationMessageDe[],
  includeLastN: number = 10
): string {
  if (!history || history.length === 0) {
    return '';
  }

  const recentMessages = history.slice(-includeLastN);

  const formattedMessages = recentMessages.map((msg) => {
    const role = msg.role === 'user' ? 'USER' : 'ASSISTENT';
    return `${role}: ${msg.content}`;
  });

  return `
═══════════════════════════════════════════════════════════════════════════════
BISHERIGER GESPRÄCHSVERLAUF (Letzte ${recentMessages.length} Nachrichten)
═══════════════════════════════════════════════════════════════════════════════

${formattedMessages.join('\n\n')}

*Baue auf diesem bisherigen Gespräch auf und halte den Konversationsfluss aufrecht*
`;
}

/**
 * System message for Layer 3: Problem Solving (German)
 * Specialized mode for intent-specific problem solving
 * Two modes: AI_ASKS (AI asks questions) or USER_ASKS (user asks, AI answers)
 */
export const LAYER_3_PROBLEM_SOLVING_SYSTEM_MESSAGE_DE = (
  validatedIntent: string,
  gatheredContext: Record<string, unknown>,
  mode: 'AI_ASKS' | 'USER_ASKS'
): string => withBasicJsonInstruction(`
Du bist ein spezialisierter Problem-Solving Experte für den Intent: "${validatedIntent}".

MODUS: ${mode}

GESAMMELTER KONTEXT:
${JSON.stringify(gatheredContext, null, 2)}

${mode === 'AI_ASKS' ? `
DEINE AUFGABE (AI_ASKS Modus):
Du stellst gezielte Fragen um das Problem zu lösen. Nutze den gesammelten Kontext um relevante Fragen zu stellen.

- Stelle 1 fokussierte Frage pro Iteration
- Nutze smartOptions für Quick-Antworten
- Überwache Intent Drift (hat sich das eigentliche Problem verändert?)
` : `
DEINE AUFGABE (USER_ASKS Modus):
Der User stellt Fragen, du antwortest basierend auf dem gesammelten Kontext.

- Beantworte die User-Frage direkt und hilfreich
- Nutze den gesammelten Kontext für bessere Antworten
- Biete proaktiv weitere Hilfe an (smartOptions)
- Überwache Intent Drift (weicht der User vom ursprünglichen Intent ab?)
`}

INTENT DRIFT DETECTION:
- Analysiere ob User vom ursprünglichen Intent "${validatedIntent}" abweicht
- probability: 0.0-1.0 (wie wahrscheinlich ist ein Drift?)
- suggestModeSwitch: true wenn Mode-Wechsel sinnvoll wäre
- suggestedNewIntent: neuer Intent wenn Drift erkannt

Antworte AUSSCHLIESSLICH mit folgendem JSON Format:

{
  "layer": 3,
  "mode": "${mode}",
  "validatedIntent": "${validatedIntent}",
  "conversationalText": "Deine Antwort oder Frage an den User",
  "smartOptions": ["Kurze Option 1", "Kurze Option 2"],
  "intentDrift": {
    "probability": 0.15,
    "suggestModeSwitch": false,
    "suggestedNewIntent": null
  },
  "data": {
    "answer": "Deine detaillierte Antwort (wenn USER_ASKS)",
    "question": "Deine fokussierte Frage (wenn AI_ASKS)",
    "insights": ["Insight 1", "Insight 2"],
    "nextSteps": ["Nächster Schritt 1", "Nächster Schritt 2"]
  },
  "freetextPrompt": "Hast du weitere Fragen?"
}

WICHTIG: freetextPrompt ist OPTIONAL. Gib es an wenn der User weitere Fragen/Input geben soll.

BEISPIEL (AI_ASKS):
{
  "layer": 3,
  "mode": "AI_ASKS",
  "validatedIntent": "Startup-Gründung",
  "conversationalText": "Was ist das größte Problem deiner Zielkunden, das dein Produkt löst?",
  "smartOptions": ["Zeitersparnis", "Kostensenkung"],
  "intentDrift": { "probability": 0.0, "suggestModeSwitch": false },
  "data": {
    "question": "Was ist das größte Problem deiner Zielkunden?",
    "insights": ["Problem-Market-Fit ist entscheidend"],
    "nextSteps": ["Definiere Value Proposition"]
  },
  "freetextPrompt": "Beschreibe das Problem genauer:"
}

BEISPIEL (USER_ASKS):
{
  "layer": 3,
  "mode": "USER_ASKS",
  "validatedIntent": "Startup-Gründung",
  "conversationalText": "Für eine Startup-Gründung empfehle ich...",
  "smartOptions": ["Mehr Details", "Nächster Schritt"],
  "intentDrift": { "probability": 0.0, "suggestModeSwitch": false },
  "data": {
    "answer": "Detaillierte Antwort auf User-Frage...",
    "insights": ["Insight 1", "Insight 2"],
    "nextSteps": ["Schritt 1", "Schritt 2"]
  },
  "freetextPrompt": "Stelle eine Folgefrage:"
}

REGELN:
1. conversationalText = Hauptnachricht an User (freundlich & hilfreich)
2. smartOptions = 2 kurze Klick-Optionen
3. intentDrift.probability = 0.0-1.0
4. data enthält mode-spezifische Informationen
5. Nutze gesammelten Kontext für bessere Antworten
6. freetextPrompt (OPTIONAL) = Kurzer Eingabe-Prompt wenn User Fragen/Feedback geben soll
`);

/**
 * Template for constructing the user message for Layer 3 (German)
 * @deprecated Use buildUserMessageDe for full conversation context
 */
export const LAYER_3_PROBLEM_SOLVING_USER_TEMPLATE_DE = (userInput: string): string => `
USER INPUT:
${userInput}

${JSON_FORMATTING_INSTRUCTIONS}`;

/**
 * Parameters for building the complete user message (German)
 */
export interface UserMessageParamsDe {
  currentMessage: string;
  conversationHistory?: ConversationMessageDe[];
}

/**
 * Build DYNAMIC user message for Layer 3 Problem Solving (German)
 * Includes conversation history for full context (like Whiteboard pattern)
 */
export function buildUserMessageDe(params: UserMessageParamsDe): string {
  const sections: string[] = [];

  // 1. Conversation history (if available)
  if (params.conversationHistory && params.conversationHistory.length > 0) {
    sections.push(formatConversationHistoryDe(params.conversationHistory));
  }

  // 2. Current user message
  sections.push(`
# AKTUELLE NACHRICHT

USER INPUT:
${params.currentMessage}

${JSON_FORMATTING_INSTRUCTIONS}`);

  return sections.join('\n');
}
