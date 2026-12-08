// src/ai-messages/shared/json-formatting.constants.ts

/**
 * Central JSON formatting instructions for consistent AI responses
 * Use these constants in all AI message templates to ensure proper JSON output
 */

/**
 * Standard JSON formatting instructions for all AI responses
 * Append this to system messages or user templates
 */
export const JSON_FORMATTING_INSTRUCTIONS = `
WICHTIGE FORMATIERUNGSANWEISUNGEN:
- Gib AUSSCHLIESSLICH reines JSON ohne jegliche Formatierung zurück
- Verwende KEINE HTML-Entitäten wie <br> oder &nbsp;
- Verwende KEINE Markdown-Formatierung wie \`\`\`json oder \`\`\`
- Verwende KEINE Zeilenumbrüche innerhalb der JSON-Strings
- Beginne deine Antwort direkt mit { und ende mit }
- Alle Texte in den JSON-Werten sollen als einfache Strings ohne zusätzliche Formatierung geschrieben werden

Stelle sicher, dass deine Antwort ausschließlich ein valides JSON-Objekt ist, das direkt geparst werden kann.`;

/**
 * Basic JSON instruction for system messages (shorter version)
 */
export const BASIC_JSON_INSTRUCTION = `Liefere ausschließlich JSON. Keine Codeblöcke, keine Backticks, nur ein einziges JSON-Objekt.`;

/**
 * Extended JSON instruction with example (for user templates)
 */
export const JSON_INSTRUCTION_WITH_EXAMPLE = `${JSON_FORMATTING_INSTRUCTIONS}

BEISPIEL für korrekte Formatierung:
{"technicalSkillsScore": 75, "experienceScore": 80, "analysis": "Der Bewerber erfüllt die meisten Anforderungen"}

FALSCH wäre:
\`\`\`json<br>{"technicalSkillsScore": 75<br>...`;

/**
 * Utility function to append JSON instructions to any message
 */
export function withJsonInstructions(message: string): string {
  return `${message}\n\n${JSON_FORMATTING_INSTRUCTIONS}`;
}

/**
 * Utility function to append basic JSON instruction to system messages
 */
export function withBasicJsonInstruction(systemMessage: string): string {
  return `${systemMessage}\n${BASIC_JSON_INSTRUCTION}`;
}

/**
 * JSON Array formatting instructions for AI responses that should return arrays
 * Use this when you expect the AI to return an array of items, not a single object
 */
export const JSON_ARRAY_FORMATTING_INSTRUCTIONS = `
KRITISCHE FORMATIERUNGSANWEISUNGEN FÜR JSON ARRAYS:
- Gib AUSSCHLIESSLICH ein JSON ARRAY zurück - beginne mit [ und ende mit ]
- Achte darauf valide das Array zu schließen, also mit ] und nicht mit ]]
- KEIN umhüllendes Objekt mit einem Key - direkt das Array zurückgeben!
- KEINE Markdown-Formatierung wie \`\`\`json oder \`\`\`
- KEINE HTML-Entitäten wie <br> oder &nbsp;
- KEINE Zeilenumbrüche innerhalb der JSON-Strings
- Alle Texte in den JSON-Werten sollen als einfache Strings ohne zusätzliche Formatierung geschrieben werden

BEISPIEL - RICHTIG:
[{"Name": "Beispiel 1", "Werte": ["A", "B"]}, {"Name": "Beispiel 2", "Werte": ["C", "D"]}]

BEISPIEL - FALSCH (nicht verwenden):
{"Items": [{"Name": "Beispiel 1"}]}
{"Results": [...]}

Stelle sicher, dass deine Antwort ausschließlich ein valides JSON Array ist, das direkt geparst werden kann.`;

/**
 * Utility function to append array-specific JSON instruction to system messages
 * Use this for all AI use cases that expect an array response
 */
export function withArrayJsonInstruction(systemMessage: string): string {
  return `${systemMessage}\nLiefere ausschließlich ein JSON Array. Keine Codeblöcke, keine Backticks, keine umhüllenden Objekte mit Keys - nur das reine JSON Array beginnend mit [ und endend mit ].`;
}
