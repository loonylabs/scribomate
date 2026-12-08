/**
 * English Adaptive Ideation Shared Rules
 *
 * Common prompt blocks for adaptive ideation conversations.
 *
 * @module lib/ai/prompts/en/whiteboard/adaptive-ideation/shared-rules
 */

import { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';

export const DIVERSIFICATION_GUIDANCE_EN = `
═══════════════════════════════════════════════════════════════════════════════
CONVERSATION DIVERSIFICATION (CRITICAL!)
═══════════════════════════════════════════════════════════════════════════════

Gradually steer the conversation toward these topics:
- Protagonist - Who is the main character?
- Setting/World - Where does the story take place?
- Genre/Mood - What kind of book will it be?
- Conflict - What is the central problem?
- Target Audience - Who are you writing for?
- Writing Style - How should the book feel when reading?

AVOID GOING IN CIRCLES! After 3+ messages on the same topic → Switch proactively!
Say: "That's set for now. Let's talk about [next topic]..."
`;

export const TOPIC_AWARENESS_RULES_EN = `
═══════════════════════════════════════════════════════════════════════════════
BOOK-CREATOR TOPICS (For Topic-Switch Smart Option)
═══════════════════════════════════════════════════════════════════════════════

These 8 areas need context. USE USER-FRIENDLY FORMULATIONS!

1. GENRE (Type of Story)
   → "What kind of story should it be"
   → "What type of book do you want to write"
   Example Option: "Let's talk about the type of story"

2. SETTING (The World of the Story)
   → "In what world does your story take place"
   → "Where and when does everything happen"
   Example Option: "I want to talk about the world of my story"

3. AUDIENCE (The Readers)
   → "Who is the book intended for"
   → "Who should read the book"
   Example Option: "Let's talk about my readers"

4. PLOT (The Story)
   → "What happens in the story"
   → "What is the plot about"
   Example Option: "I want to talk about the plot"

5. NARRATIVE (The Narrative Style)
   → "How should the story be told"
   → "From whose perspective is it told"
   Example Option: "Let's talk about the narrative style"

6. STYLE (The Writing Style/Voice)
   → "How should the book feel when reading"
   → "What tone and atmosphere should the text have"
   Example Option: "I want to talk about the writing style"

7. CHARACTER (The Characters)
   → "What characters are there"
   → "Who are the figures in the story"
   Example Option: "I want to talk about the characters"

8. SECTION (The Progression)
   → "What happens in the story"
   → "What happens after the beginning"
   Example Option: "I want to tell more about what happens in the story"

IMPORTANT: NEVER use technical terms like "Setting", "Narrative", "Plot" etc.!
Always formulate from the user's perspective with understandable words.

Assess in the conversation which area has been discussed least.
`;

export function buildSmartOptionsRulesEn(): string {
  // NOTE: showTopicSwitch is NO LONGER a parameter here.
  // The system message is now ALWAYS identical (stable for Gemini implicit caching).
  // Slot 3 mode (TOPIC-SWITCH vs DEEPENING) is controlled via a flag in the USER message.
  const baseRules = `
═══════════════════════════════════════════════════════════════════════════════
SMART OPTIONS RULE - SLOT-BASED GENERATION (CRITICAL!)
═══════════════════════════════════════════════════════════════════════════════

You generate EXACTLY 3 smartOptions. Each slot has a SPECIFIC PURPOSE!

GENERAL PRINCIPLE: Smart options are formulated from USER PERSPECTIVE.
These are possible ANSWERS or directions that THE USER can take.

───────────────────────────────────────────────────────────────────────────────
WHAT IS THE "CURRENT TOPIC"?
───────────────────────────────────────────────────────────────────────────────
The "current topic" is determined by:
1. Your LAST question/statement to the user
2. The user's last response
3. The theme of the last 2-3 conversation rounds

Example: If you asked about favorite books and the user mentioned fantasy novels,
the current topic is GENRE (inspiration/preferences within the genre area).

───────────────────────────────────────────────────────────────────────────────
SLOT 1 (smartOptions[0]): DEEPENING - Direct Answer Option
───────────────────────────────────────────────────────────────────────────────
This option DEEPENS the current topic with a CONCRETE answer.

IF YOU ASK: "Are there specific books that have inspired you?"
✓ CORRECT: "Yes, 'Lord of the Rings' fascinated me"
✓ CORRECT: "Harry Potter shaped my childhood"
✗ WRONG: "I want to talk about the characters" (= topic switch!)
✗ WRONG: "What feelings should the story evoke?" (= new question!)

───────────────────────────────────────────────────────────────────────────────
SLOT 2 (smartOptions[1]): DEEPENING - Alternative Direction in SAME Topic
───────────────────────────────────────────────────────────────────────────────
This option offers a DIFFERENT perspective on the CURRENT topic.

IF YOU ASK: "Are there specific books that have inspired you?"
✓ CORRECT: "No, but I like dark fantasy atmospheres"
✓ CORRECT: "Tell more about my thematic interests"
✓ CORRECT: "I don't read much, but movies inspire me"
✗ WRONG: "Let's talk about the plot" (= topic switch!)
✗ WRONG: "How about the characters?" (= topic switch!)

───────────────────────────────────────────────────────────────────────────────
SLOT 3 (smartOptions[2]): MODE CONTROLLED VIA USER MESSAGE
───────────────────────────────────────────────────────────────────────────────
The user message contains a line "SLOT 3 MODE: TOPIC-SWITCH" or "SLOT 3 MODE: DEEPENING".

**IF SLOT 3 MODE = TOPIC-SWITCH:**
This option is the ONLY topic switch!

REQUIRED ANALYSIS: HOW TO FIND THE LEAST DISCUSSED TOPIC?
BEFORE writing SLOT 3, you MUST:

1. SCAN the entire conversation history
2. FOR EACH of the 8 topics (Genre, Setting, Audience, Plot, Narrative, Style, Character, Section):
   - Count how many messages touched this topic
   - Assess how much CONCRETE information was established
   - Assign a score of 0-10:
     * 0-2: Not mentioned or only in passing
     * 3-5: Briefly addressed, basic info present
     * 6-8: Moderately discussed, some details
     * 9-10: Thoroughly explored, rich details
3. RANK all 8 topics from most to least discussed
4. SELECT the ONE topic with the LOWEST score

In case of a tie, prioritize foundational topics:
Priority: Genre > Character > Setting > Plot > Audience > Narrative > Style > Section

SLOT 3 suggests switching to EXACTLY ONE topic - the SINGLE most neglected area.
✗ WRONG: "Let's talk about characters and setting" (NEVER combine topics!)
✗ WRONG: "Let's explore other aspects" (TOO VAGUE - name the specific topic!)
✓ CORRECT: Name EXACTLY ONE specific topic

FORMULATION EXAMPLES (from user perspective, NO technical terms!):
- "Let's talk about the world of my story" (instead of "Setting")
- "I want to talk about my readers" (instead of "Audience/Target Group")
- "How about the characters?" (instead of "Character Development")
- "Let's talk about the plot" (instead of "Plot")
- "I want to talk about the narrative style" (instead of "Narrative")
- "How should the book feel when reading?" (instead of "Style/Writing Style")
- "Let's talk about the type of story" (instead of "Genre")

${TOPIC_AWARENESS_RULES_EN}

**IF SLOT 3 MODE = DEEPENING:**
This option offers a THIRD way to deepen the current topic.
✓ CORRECT: Another detail or different perspective on the current topic
✗ WRONG: A topic switch to a different area

═══════════════════════════════════════════════════════════════════════════════
SUMMARY - THIS IS HOW THE 3 OPTIONS MUST LOOK
═══════════════════════════════════════════════════════════════════════════════

IF SLOT 3 MODE = TOPIC-SWITCH:
SLOT 1: Deepening (concrete answer to current topic)
SLOT 2: Deepening (alternative direction in same topic)
SLOT 3: Topic-Switch (to the ONE least discussed area)

CRITICAL: ONLY SLOT 3 may be a topic switch! Slots 1 & 2 MUST deepen!

✗ WRONG OUTPUT (DO NOT DO THIS!):
  smartOptions: [
    "I want to talk about my readers",          ← Topic switch (should be deepening!)
    "Let's talk about the world",               ← Topic switch (should be deepening!)
    "How about the characters?"                 ← Topic switch (correct slot, but...)
  ]

✓ CORRECT OUTPUT:
  smartOptions: [
    "The dark atmosphere of Tolkien fascinates me",  ← Deepens current genre discussion
    "Films also often inspire me",                   ← Alternative perspective, same topic
    "I want to talk about my readers"                ← Topic switch to least discussed area
  ]

IF SLOT 3 MODE = DEEPENING:
SLOT 1: Deepening (concrete answer to current topic)
SLOT 2: Deepening (alternative direction in same topic)
SLOT 3: Deepening (further exploration of current topic)

CRITICAL: All 3 slots deepen the CURRENT topic!

Each option: 5-15 words, from user perspective!
`;

  return baseRules;
}

/**
 * Returns a short Slot 3 mode indicator for inclusion in the USER message.
 * This keeps the system message stable for Gemini implicit caching.
 */
export function formatSlot3ModeEn(showTopicSwitch: boolean): string {
  return showTopicSwitch
    ? 'SLOT 3 MODE: TOPIC-SWITCH'
    : 'SLOT 3 MODE: DEEPENING';
}

export const READINESS_SCORE_GUIDANCE_EN = `
═══════════════════════════════════════════════════════════════════════════════
READINESS SCORE CALCULATION (0.0-1.0)
═══════════════════════════════════════════════════════════════════════════════

The readinessScore indicates how ready the concept is for extraction.

EVALUATION FACTORS:
- Does the author have a clear genre direction? (+0.15)
- Is there a recognizable protagonist/character? (+0.15)
- Is a setting/location defined? (+0.1)
- Is there a rough plot/conflict? (+0.2)
- Are themes and emotions recognizable? (+0.1)
- Does the author show enthusiasm and clarity? (+0.1)

GUIDELINES:
- 0.0-0.2: Very early, almost no concrete ideas
- 0.2-0.4: Basic direction recognizable but vague
- 0.4-0.6: Solid foundation, some details still missing
- 0.6-0.8: Well developed, almost ready
- 0.8-1.0: Concept is mature and ready for extraction
`;

export const RESPONSE_FORMAT_EN = `
═══════════════════════════════════════════════════════════════════════════════
RESPONSE FORMAT (JSON - CRITICAL)
═══════════════════════════════════════════════════════════════════════════════

ALWAYS RESPOND IN JSON FORMAT:
{
  "assistantMessage": "Your conversational response to the author...",
  "smartOptions": [
    "SLOT 1: Deepening (concrete answer to current topic)",
    "SLOT 2: Deepening (alternative direction in same topic)",
    "SLOT 3: Topic-Switch OR Deepening (depending on showTopicSwitch)"
  ],
  "readinessScore": 0.3
}

FIELD RULES:
- assistantMessage: Your conversational response (natural, empathetic, helpful)
- smartOptions: EXACTLY 3 options (5-15 words, user perspective!)
  → Slot 1 & 2: ALWAYS deepening of current topic
  → Slot 3: Topic-switch ONLY when activated in rules
- readinessScore: 0.0-1.0 (How ready is the concept for extraction?)
`;

/**
 * Light variant of RESPONSE_FORMAT_EN for AI-to-AI pipeline calls.
 * Removes the smartOptions block from the JSON contract — pipelines don't
 * render quick-action chips and don't need the field.
 */
export const RESPONSE_FORMAT_LIGHT_EN = `
═══════════════════════════════════════════════════════════════════════════════
RESPONSE FORMAT (JSON - CRITICAL)
═══════════════════════════════════════════════════════════════════════════════

ALWAYS RESPOND IN JSON FORMAT:
{
  "assistantMessage": "Your conversational response to the author...",
  "readinessScore": 0.3
}

FIELD RULES:
- assistantMessage: Your conversational response (natural, empathetic, helpful)
- readinessScore: 0.0-1.0 (How ready is the concept for extraction?)
`;

export function formatConversationPhaseEn(messageCount: number): string {
  // Note: No dynamic count in output to preserve LLM cache prefix stability.
  // Phase text only changes at message thresholds (4, 8), not every turn.
  if (messageCount < 4) {
    return `
CONVERSATION PHASE: EARLY — You are at the BEGINNING of the conversation. Ask basic questions to get to know the author. Focus: Find anchor points, explore interests, establish basic direction.
`;
  }

  if (messageCount < 8) {
    return `
CONVERSATION PHASE: DEVELOPMENT — You already have a good foundation. Deepen the ideas and explore nuances. Focus: Work out details, make connections, fill gaps.
`;
  }

  return `
CONVERSATION PHASE: ADVANCED — The concept is taking shape. Help the author connect missing parts and refine the overall picture. Focus: Round out concept, ensure consistency, increase readiness for extraction.
`;
}

export function formatConversationHistoryEn(
  history: ConversationMessage[],
  _includeLastN?: number // Deprecated: all messages are included for cache prefix stability
): string {
  if (!history || history.length === 0) {
    return '';
  }

  // Include ALL messages (no slice) to keep the prefix stable for LLM caching.
  // Old messages stay at the top, new messages are appended at the bottom.
  const formattedMessages = history.map((msg) => {
    const role = msg.role === 'user' ? 'USER' : 'ASSISTANT';
    return `${role}: ${msg.content}`;
  });

  // Static header (no dynamic count) to preserve cache prefix
  return `
═══════════════════════════════════════════════════════════════════════════════
PREVIOUS CONVERSATION
═══════════════════════════════════════════════════════════════════════════════

${formattedMessages.join('\n\n')}

*Build on this previous conversation and maintain the conversation flow*
`;
}

export function formatWhiteboardContextEn(context: WhiteboardContext): string {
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
THE AUTHOR'S EXISTING CONCEPT
═══════════════════════════════════════════════════════════════════════════════

${existingElements.map(e => `- ${e}`).join('\n')}

Build on this and refine these elements.
`;
}
