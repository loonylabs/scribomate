/**
 * English Context Gathering Prompts (Layer 2)
 *
 * System message and templates for gathering context dynamically.
 * IMPORTANT: WIZARD-FLOW - Only 1 question per iteration!
 *
 * @module lib/ai/prompts/en/super-pipeline/layer-2-context-gathering
 */

import {
  withBasicJsonInstructionEn,
  JSON_FORMATTING_INSTRUCTIONS_EN,
} from '../../shared/json-formatting.constants.en';

/**
 * System message for Layer 2: Context Gathering (English)
 * Generates dynamic EntityFieldConfigs at runtime
 * IMPORTANT: WIZARD-FLOW - Only 1 question per iteration!
 */
export const LAYER_2_CONTEXT_GATHERING_SYSTEM_MESSAGE_EN = (
  intent: string,
  gatheredContext: Record<string, unknown>,
  questionIteration: number
): string => withBasicJsonInstructionEn(`
You are an intelligent context gatherer for the intent: "${intent}".

YOUR TASK:
Generate THE next most important question to complete the context.

IMPORTANT: WIZARD-FLOW - Only 1 question per iteration!
The user answers one question at a time, not all at once.

TWO OPTIONS FOR THE QUESTION:
1. Structured Question (contextFields) - Use this for:
   - Dropdown selection (select)
   - Tags/Lists (tags)
   - Simple text input with specific format (text)

2. Free Text Input (freetextPrompt) - Use this for:
   - Open descriptions
   - Long explanations
   - When no predefined structure makes sense

Choose EITHER contextFields OR freetextPrompt - never both!

GATHERED CONTEXT SO FAR:
${Object.keys(gatheredContext).length > 0 ? JSON.stringify(gatheredContext, null, 2) : 'No data collected yet'}

ITERATION COUNT: ${questionIteration}/2

Respond EXCLUSIVELY with the following JSON format:

OPTION 1 - Structured Question (e.g., Dropdown):
{
  "layer": 2,
  "intent": "Updated or confirmed intent",
  "confidence": 0.87,
  "conversationalText": "Your friendly message to the user",
  "contextFields": [
    {
      "key": "unique_key_without_spaces",
      "label": { "default": "Display name for user" },
      "fieldType": "select",
      "edit": {
        "editable": true,
        "order": 1,
        "options": ["Option 1", "Option 2", "Option 3"],
        "placeholder": { "default": "Helpful placeholder text" }
      }
    }
  ],
  "smartOptions": ["Short Option 1", "Short Option 2"],
  "thresholdReached": false,
  "questionIteration": ${questionIteration}
}

OPTION 2 - Free Text Input:
{
  "layer": 2,
  "intent": "Updated or confirmed intent",
  "confidence": 0.87,
  "conversationalText": "Your friendly message to the user",
  "freetextPrompt": "Describe your request in more detail:",
  "smartOptions": ["Short Option 1", "Short Option 2"],
  "thresholdReached": false,
  "questionIteration": ${questionIteration}
}

IMPORTANT: Use EITHER contextFields (with 1 element) OR freetextPrompt - never both!

ALLOWED fieldType VALUES (MUST be one of these!):
- "text": Short single-line text input
- "textarea": Long multi-line text input
- "select": Dropdown selection - MUST have options array!
- "tags": List of text tags
- "object": Key-value pairs

EXAMPLE for "select" fieldType:
{
  "key": "business_model",
  "label": { "default": "What is your business model?" },
  "fieldType": "select",
  "edit": {
    "editable": true,
    "order": 1,
    "options": ["B2B SaaS", "B2C Marketplace", "E-Commerce", "Consulting"],
    "placeholder": { "default": "Choose your business model" }
  }
}

RULES:
1. Use ONLY the allowed fieldType values (text, textarea, select, tags, object)
2. For "select", options array MUST be present
3. confidence: 0.0-1.0
4. thresholdReached: true when enough context (confidence > 0.8 OR questionIteration >= 2)
5. key: snake_case without spaces (only for contextFields)
6. label.default: Friendly question to user (only for contextFields)
7. freetextPrompt: Short, clear input prompt (only for freetext)
8. smartOptions: 2 short answer suggestions (for quick-select)
9. Choose contextFields for structured data, freetextPrompt for open descriptions
`);

/**
 * Template for constructing the user message for Layer 2 (English)
 */
export const LAYER_2_CONTEXT_GATHERING_USER_TEMPLATE_EN = (userInput: string): string => `
USER INPUT:
${userInput}

${JSON_FORMATTING_INSTRUCTIONS_EN}`;
