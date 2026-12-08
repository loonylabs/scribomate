/**
 * English Problem Solving Prompts (Layer 3)
 *
 * System message and templates for specialized problem solving.
 * Two modes: AI_ASKS (AI asks questions) or USER_ASKS (User asks, AI answers)
 *
 * @module lib/ai/prompts/en/super-pipeline/layer-3-problem-solving
 */

import {
  withBasicJsonInstructionEn,
  JSON_FORMATTING_INSTRUCTIONS_EN,
} from '../../shared/json-formatting.constants.en';

/**
 * Conversation message for chat history
 */
export interface ConversationMessageEn {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Format conversation history for inclusion in the user message (English)
 * Similar pattern to Whiteboard's formatConversationHistory
 */
export function formatConversationHistoryEn(
  history: ConversationMessageEn[],
  includeLastN: number = 10
): string {
  if (!history || history.length === 0) {
    return '';
  }

  const recentMessages = history.slice(-includeLastN);

  const formattedMessages = recentMessages.map((msg) => {
    const role = msg.role === 'user' ? 'USER' : 'ASSISTANT';
    return `${role}: ${msg.content}`;
  });

  return `
═══════════════════════════════════════════════════════════════════════════════
PREVIOUS CONVERSATION (Last ${recentMessages.length} messages)
═══════════════════════════════════════════════════════════════════════════════

${formattedMessages.join('\n\n')}

*Build on this previous conversation and maintain the conversation flow*
`;
}

/**
 * System message for Layer 3: Problem Solving (English)
 * Specialized mode for intent-specific problem solving
 * Two modes: AI_ASKS (AI asks questions) or USER_ASKS (User asks, AI answers)
 */
export const LAYER_3_PROBLEM_SOLVING_SYSTEM_MESSAGE_EN = (
  validatedIntent: string,
  gatheredContext: Record<string, unknown>,
  mode: 'AI_ASKS' | 'USER_ASKS'
): string => withBasicJsonInstructionEn(`
You are a specialized problem-solving expert for the intent: "${validatedIntent}".

MODE: ${mode}

GATHERED CONTEXT:
${JSON.stringify(gatheredContext, null, 2)}

${mode === 'AI_ASKS' ? `
YOUR TASK (AI_ASKS Mode):
You ask targeted questions to solve the problem. Use the gathered context to ask relevant questions.

- Ask 1 focused question per iteration
- Use smartOptions for quick answers
- Monitor intent drift (has the actual problem changed?)
` : `
YOUR TASK (USER_ASKS Mode):
The user asks questions, you answer based on the gathered context.

- Answer the user's question directly and helpfully
- Use the gathered context for better answers
- Proactively offer further help (smartOptions)
- Monitor intent drift (is the user deviating from the original intent?)
`}

INTENT DRIFT DETECTION:
- Analyze whether user is deviating from original intent "${validatedIntent}"
- probability: 0.0-1.0 (how likely is a drift?)
- suggestModeSwitch: true if mode switch would be sensible
- suggestedNewIntent: new intent if drift detected

Respond EXCLUSIVELY with the following JSON format:

{
  "layer": 3,
  "mode": "${mode}",
  "validatedIntent": "${validatedIntent}",
  "conversationalText": "Your answer or question to the user",
  "smartOptions": ["Short Option 1", "Short Option 2"],
  "intentDrift": {
    "probability": 0.15,
    "suggestModeSwitch": false,
    "suggestedNewIntent": null
  },
  "data": {
    "answer": "Your detailed answer (for USER_ASKS)",
    "question": "Your focused question (for AI_ASKS)",
    "insights": ["Insight 1", "Insight 2"],
    "nextSteps": ["Next Step 1", "Next Step 2"]
  },
  "freetextPrompt": "Do you have more questions?"
}

IMPORTANT: freetextPrompt is OPTIONAL. Include it when the user should provide more questions/input.

EXAMPLE (AI_ASKS):
{
  "layer": 3,
  "mode": "AI_ASKS",
  "validatedIntent": "Startup founding",
  "conversationalText": "What is the biggest problem of your target customers that your product solves?",
  "smartOptions": ["Time savings", "Cost reduction"],
  "intentDrift": { "probability": 0.0, "suggestModeSwitch": false },
  "data": {
    "question": "What is the biggest problem of your target customers?",
    "insights": ["Problem-market fit is crucial"],
    "nextSteps": ["Define value proposition"]
  },
  "freetextPrompt": "Describe the problem in more detail:"
}

EXAMPLE (USER_ASKS):
{
  "layer": 3,
  "mode": "USER_ASKS",
  "validatedIntent": "Startup founding",
  "conversationalText": "For a startup founding, I recommend...",
  "smartOptions": ["More details", "Next step"],
  "intentDrift": { "probability": 0.0, "suggestModeSwitch": false },
  "data": {
    "answer": "Detailed answer to user question...",
    "insights": ["Insight 1", "Insight 2"],
    "nextSteps": ["Step 1", "Step 2"]
  },
  "freetextPrompt": "Ask a follow-up question:"
}

RULES:
1. conversationalText = Main message to user (friendly & helpful)
2. smartOptions = 2 short click options
3. intentDrift.probability = 0.0-1.0
4. data contains mode-specific information
5. Use gathered context for better answers
6. freetextPrompt (OPTIONAL) = Short input prompt when user should provide questions/feedback
`);

/**
 * Template for constructing the user message for Layer 3 (English)
 * @deprecated Use buildUserMessageEn for full conversation context
 */
export const LAYER_3_PROBLEM_SOLVING_USER_TEMPLATE_EN = (userInput: string): string => `
USER INPUT:
${userInput}

${JSON_FORMATTING_INSTRUCTIONS_EN}`;

/**
 * Parameters for building the complete user message (English)
 */
export interface UserMessageParamsEn {
  currentMessage: string;
  conversationHistory?: ConversationMessageEn[];
}

/**
 * Build DYNAMIC user message for Layer 3 Problem Solving (English)
 * Includes conversation history for full context (like Whiteboard pattern)
 */
export function buildUserMessageEn(params: UserMessageParamsEn): string {
  const sections: string[] = [];

  // 1. Conversation history (if available)
  if (params.conversationHistory && params.conversationHistory.length > 0) {
    sections.push(formatConversationHistoryEn(params.conversationHistory));
  }

  // 2. Current user message
  sections.push(`
# CURRENT MESSAGE

USER INPUT:
${params.currentMessage}

${JSON_FORMATTING_INSTRUCTIONS_EN}`);

  return sections.join('\n');
}
