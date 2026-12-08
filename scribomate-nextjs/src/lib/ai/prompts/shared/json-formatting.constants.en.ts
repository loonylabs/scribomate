/**
 * English JSON Formatting Constants
 *
 * Central JSON formatting instructions for consistent AI responses (English)
 * Use these constants in all English AI message templates to ensure proper JSON output
 *
 * @module lib/ai/prompts/shared/json-formatting.constants.en
 */

/**
 * Standard JSON formatting instructions for all AI responses (English)
 * Append this to system messages or user templates
 */
export const JSON_FORMATTING_INSTRUCTIONS_EN = `
IMPORTANT FORMATTING INSTRUCTIONS:
- Return ONLY pure JSON without any formatting
- Do NOT use HTML entities like <br> or &nbsp;
- Do NOT use Markdown formatting like \`\`\`json or \`\`\`
- Do NOT use line breaks within JSON strings
- Start your response directly with { and end with }
- All text in JSON values should be written as simple strings without additional formatting

Ensure your response is exclusively a valid JSON object that can be directly parsed.`;

/**
 * Basic JSON instruction for system messages (shorter version - English)
 */
export const BASIC_JSON_INSTRUCTION_EN = `Deliver exclusively JSON. No code blocks, no backticks, only a single JSON object.`;

/**
 * Extended JSON instruction with example (for user templates - English)
 */
export const JSON_INSTRUCTION_WITH_EXAMPLE_EN = `${JSON_FORMATTING_INSTRUCTIONS_EN}

EXAMPLE for correct formatting:
{"technicalSkillsScore": 75, "experienceScore": 80, "analysis": "The applicant meets most requirements"}

INCORRECT would be:
\`\`\`json<br>{"technicalSkillsScore": 75<br>...`;

/**
 * Utility function to append JSON instructions to any message (English)
 */
export function withJsonInstructionsEn(message: string): string {
  return `${message}\n\n${JSON_FORMATTING_INSTRUCTIONS_EN}`;
}

/**
 * Utility function to append basic JSON instruction to system messages (English)
 */
export function withBasicJsonInstructionEn(systemMessage: string): string {
  return `${systemMessage}\n${BASIC_JSON_INSTRUCTION_EN}`;
}

/**
 * JSON Array formatting instructions for AI responses that should return arrays (English)
 * Use this when you expect the AI to return an array of items, not a single object
 */
export const JSON_ARRAY_FORMATTING_INSTRUCTIONS_EN = `
CRITICAL FORMATTING INSTRUCTIONS FOR JSON ARRAYS:
- Return ONLY a JSON ARRAY - start with [ and end with ]
- Make sure to properly close the array with ] and not ]]
- NO wrapping object with a key - return the array directly!
- NO Markdown formatting like \`\`\`json or \`\`\`
- NO HTML entities like <br> or &nbsp;
- NO line breaks within JSON strings
- All text in JSON values should be written as simple strings without additional formatting

EXAMPLE - CORRECT:
[{"Name": "Example 1", "Values": ["A", "B"]}, {"Name": "Example 2", "Values": ["C", "D"]}]

EXAMPLE - INCORRECT (do not use):
{"Items": [{"Name": "Example 1"}]}
{"Results": [...]}

Ensure your response is exclusively a valid JSON Array that can be directly parsed.`;

/**
 * Utility function to append array-specific JSON instruction to system messages (English)
 * Use this for all AI use cases that expect an array response
 */
export function withArrayJsonInstructionEn(systemMessage: string): string {
  return `${systemMessage}\nDeliver exclusively a JSON Array. No code blocks, no backticks, no wrapping objects with keys - only the pure JSON Array starting with [ and ending with ].`;
}
