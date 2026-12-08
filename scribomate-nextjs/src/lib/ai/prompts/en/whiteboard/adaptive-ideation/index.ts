/**
 * English Adaptive Ideation Prompts
 *
 * Central export for all English adaptive ideation prompt components.
 *
 * @module lib/ai/prompts/en/whiteboard/adaptive-ideation
 */

export {
  beiNullSystemMessageEn,
  loseIdeeSystemMessageEn,
  klareIdeeSystemMessageEn,
} from './personas';

export {
  DIVERSIFICATION_GUIDANCE_EN,
  TOPIC_AWARENESS_RULES_EN,
  READINESS_SCORE_GUIDANCE_EN,
  RESPONSE_FORMAT_EN,
  RESPONSE_FORMAT_LIGHT_EN,
  buildSmartOptionsRulesEn,
  formatConversationPhaseEn,
  formatConversationHistoryEn,
  formatWhiteboardContextEn,
  formatSlot3ModeEn,
} from './shared-rules';

import type { UserType } from '@/lib/ai/prompts/whiteboard/adaptive-ideation.messages';
import type { AdaptiveIdeationMode } from '@/lib/ai/prompts/whiteboard/adaptive-ideation.messages';
import type { WhiteboardSeriesContextData } from '@/lib/hooks/useWhiteboardSeriesContext';
import { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';
import { BookType } from '@/shared/config/book-types.config';
import {
  beiNullSystemMessageEn,
  loseIdeeSystemMessageEn,
  klareIdeeSystemMessageEn,
  beiNullPersonaCoreEn,
  beiNullReadinessScoreBlockEn,
  loseIdeePersonaCoreEn,
  loseIdeeReadinessScoreBlockEn,
  klareIdeePersonaCoreEn,
  klareIdeeReadinessScoreBlockEn,
} from './personas';
import {
  episodenEntwicklerSystemMessageEn,
  formatSeriesPremiseEn,
  EPISODE_DIVERSIFICATION_GUIDANCE_EN,
  EPISODE_READINESS_SCORE_GUIDANCE_EN,
} from './episode-persona';
import { getChildrensBookGuidanceEn } from './age-group-guidance';
import {
  DIVERSIFICATION_GUIDANCE_EN,
  READINESS_SCORE_GUIDANCE_EN,
  RESPONSE_FORMAT_EN,
  RESPONSE_FORMAT_LIGHT_EN,
  buildSmartOptionsRulesEn,
  formatConversationPhaseEn,
  formatConversationHistoryEn,
  formatWhiteboardContextEn,
  formatSlot3ModeEn,
} from './shared-rules';

const PERSONA_MESSAGES_EN: Record<UserType, string> = {
  no_idea: beiNullSystemMessageEn,
  vague_idea: loseIdeeSystemMessageEn,
  clear_idea: klareIdeeSystemMessageEn,
};

/**
 * Light persona variant for AI-to-AI pipeline calls — same persona core
 * and readiness scoring guidance, but without the SMART OPTIONS block.
 */
const PERSONA_MESSAGES_LIGHT_EN: Record<UserType, string> = {
  no_idea: `${beiNullPersonaCoreEn}${beiNullReadinessScoreBlockEn}`,
  vague_idea: `${loseIdeePersonaCoreEn}${loseIdeeReadinessScoreBlockEn}`,
  clear_idea: `${klareIdeePersonaCoreEn}${klareIdeeReadinessScoreBlockEn}`,
};

/**
 * BookType-specific guidance for adaptive ideation conversations (English)
 * Ensures AI tailors questions and suggestions to the appropriate audience
 */
const BOOK_TYPE_GUIDANCE_EN: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: CHILDREN'S BOOK (Ages 6-12)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Ask about child-appropriate protagonists (children, animals, fantasy creatures)
- Suggest positive themes: friendship, courage, family, adventure
- Focus on magical/fantastical elements that appeal to children
- Think about simple, clear conflicts with positive outcomes
- Incorporate humor and playful situations

AVOID IN YOUR SUGGESTIONS:
- Violence, death, loss (except very gently handled)
- Romantic relationships or complex emotions
- Dystopian or dark scenarios
- Morally ambiguous situations
- Frightening antagonists

TONE OF YOUR RESPONSES:
- Warm, encouraging, playful
- Exciting but never scary
- Wonderful and imaginative
`,

  [BookType.YoungAdult]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: YOUNG ADULT (Ages 12-18)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Ask about coming-of-age themes: identity, self-discovery, first love
- Suggest teenage protagonists with authentic problems
- Explore friendship, group dynamics, outsider themes
- Think about tension and adventure with emotional depth
- Address rebellion, finding one's own path, justice

AVOID IN YOUR SUGGESTIONS:
- Explicit violence or sexual content
- Excessively dark hopelessness
- Condescending or preachy tones
- Topics too childish or too adult

TONE OF YOUR RESPONSES:
- Authentic and emotional
- Dynamic and fast-paced
- Respectful of the target audience
- Hopeful despite conflicts
`,

  [BookType.Novel]: `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: NOVEL (Adults)
═══════════════════════════════════════════════════════════════════════════════

ALLOWED AND ENCOURAGED IN YOUR SUGGESTIONS:
- Complex, multidimensional characters with flaws
- Moral ambiguity and gray areas
- Deep psychological themes
- Social criticism and philosophical questions
- Romance, intense emotions, heavy themes
- Dark scenarios, tragedies
- Multiple plot lines and perspectives

CREATIVE FREEDOM:
- No thematic restrictions
- All genres from literary fiction to thriller
- Experimental narrative forms welcome

TONE OF YOUR RESPONSES:
- Literarily sophisticated
- Nuanced and layered
- Can be provocative and challenging
`,
};

/**
 * Build STATIC system message for adaptive ideation (English)
 *
 * NOTE: showTopicSwitch was removed from this function to keep the system message
 * byte-stable across all requests. This enables Gemini implicit caching (prefix match).
 * The Slot 3 mode (topic-switch vs deepening) is now controlled via the USER message.
 *
 * @param userType - User persona type (no_idea, vague_idea, clear_idea)
 * @param bookType - Optional book type for tailored guidance
 * @param targetAgeGroup - Optional age group for children's book age-specific guidance
 * @param mode - 'full' for user-facing chat (with smartOptions), 'light' for
 *   AI-to-AI pipeline calls (skips the entire smartOptions slot-rules block,
 *   the persona's smartOptions sub-block, and uses the light response format).
 */
export function buildSystemMessageEn(
  userType: UserType,
  bookType?: BookType,
  targetAgeGroup?: string,
  mode: AdaptiveIdeationMode = 'full'
): string {
  const sections: string[] = [];

  // 1. Core persona instructions (user-type specific)
  // Light mode skips the persona's SMART OPTIONS sub-block.
  const personaSource = mode === 'light' ? PERSONA_MESSAGES_LIGHT_EN : PERSONA_MESSAGES_EN;
  sections.push(personaSource[userType] || personaSource.vague_idea);

  // 2. BookType-specific guidance (if provided)
  // For children's books: use age-specific guidance when targetAgeGroup is set
  if (bookType === BookType.ChildrensBook) {
    sections.push(getChildrensBookGuidanceEn(targetAgeGroup));
  } else if (bookType && BOOK_TYPE_GUIDANCE_EN[bookType]) {
    sections.push(BOOK_TYPE_GUIDANCE_EN[bookType]);
  }

  // 3. Diversification guidance (kept in both modes — drives conversation flow)
  sections.push(DIVERSIFICATION_GUIDANCE_EN);

  // 4. Smart options rules (full mode only — the largest single block, ~200 lines)
  if (mode !== 'light') {
    sections.push(buildSmartOptionsRulesEn());
  }

  // 5. Readiness score guidance (kept in both modes — pipelines depend on the score)
  sections.push(READINESS_SCORE_GUIDANCE_EN);

  // 6. Response format — light variant strips the smartOptions field from the JSON contract
  sections.push(mode === 'light' ? RESPONSE_FORMAT_LIGHT_EN : RESPONSE_FORMAT_EN);

  // 7. Language instruction
  sections.push(`\nCOMMUNICATION: Exclusively in English.\n`);

  return sections.join('\n');
}

/**
 * Build STATIC system message for episode brainstorming (English)
 * Replaces the generic system message when brainstorming a series episode.
 * Series DNA is embedded as premise at the top, not appended.
 *
 * NOTE: showTopicSwitch removed — controlled via user message for cache stability.
 *
 * @param mode - 'full' for user-facing chat, 'light' for AI-to-AI pipeline
 *   calls (skips the smartOptions slot-rules block, uses the light JSON contract).
 */
export function buildEpisodeSystemMessageEn(
  seriesContext: WhiteboardSeriesContextData,
  bookType?: BookType,
  targetAgeGroup?: string,
  mode: AdaptiveIdeationMode = 'full'
): string {
  const sections: string[] = [];

  // 1. Episode persona (no separate smartOptions sub-block to strip in light mode)
  sections.push(episodenEntwicklerSystemMessageEn);

  // 2. Series DNA as premise (at the top, not appended)
  sections.push(formatSeriesPremiseEn(seriesContext));

  // 3. BookType-specific guidance (if provided)
  // For children's books: use age-specific guidance when targetAgeGroup is set
  if (bookType === BookType.ChildrensBook) {
    sections.push(getChildrensBookGuidanceEn(targetAgeGroup));
  } else if (bookType && BOOK_TYPE_GUIDANCE_EN[bookType]) {
    sections.push(BOOK_TYPE_GUIDANCE_EN[bookType]);
  }

  // 4. Episode-specific diversification (replaces generic)
  sections.push(EPISODE_DIVERSIFICATION_GUIDANCE_EN);

  // 5. Smart options rules (full mode only)
  if (mode !== 'light') {
    sections.push(buildSmartOptionsRulesEn());
  }

  // 6. Episode-specific readiness score (replaces generic)
  sections.push(EPISODE_READINESS_SCORE_GUIDANCE_EN);

  // 7. Response format — light variant strips smartOptions
  sections.push(mode === 'light' ? RESPONSE_FORMAT_LIGHT_EN : RESPONSE_FORMAT_EN);

  // 8. Language instruction
  sections.push(`\nCOMMUNICATION: Exclusively in English.\n`);

  return sections.join('\n');
}

/**
 * Parameters for building user message
 */
export interface UserMessageParamsEn {
  currentMessage: string;
  conversationHistory: ConversationMessage[];
  context: WhiteboardContext;
  /** Controls Slot 3 mode — moved here from system message for cache stability */
  showTopicSwitch?: boolean;
  /** Light mode skips the Slot 3 mode indicator (no smartOptions are generated). */
  mode?: AdaptiveIdeationMode;
}

/**
 * Build DYNAMIC user message for adaptive ideation (English)
 *
 * Section order optimized for LLM cache prefix stability (Gemini implicit caching):
 * 1. Conversation history (grows by appending, prefix stays stable) → CACHED
 * 2. Whiteboard context (changes rarely, only on entity extraction) → SEMI-STABLE
 * 3. Current user message (new each turn) → DYNAMIC
 * 4. Slot 3 mode indicator (topic-switch vs deepening) → DYNAMIC (full mode only)
 * 5. Phase guidance (changes at message thresholds 4, 8) → DYNAMIC
 */
export function buildUserMessageEn(params: UserMessageParamsEn): string {
  const sections: string[] = [];

  // 1. Conversation history — at the TOP for cache prefix stability
  // All messages included (no slice), old messages stay, new ones append at bottom
  if (params.conversationHistory && params.conversationHistory.length > 0) {
    sections.push(formatConversationHistoryEn(params.conversationHistory));
  }

  // 2. Existing whiteboard context — semi-stable (changes only on entity extraction)
  if (params.context && Object.keys(params.context).length > 0) {
    sections.push(formatWhiteboardContextEn(params.context));
  }

  // 3. Current user message — new each turn
  sections.push(`\n# CURRENT MESSAGE\n\n${params.currentMessage}`);

  // 4. Slot 3 mode indicator — controls topic-switch vs deepening behavior
  // Skipped in light mode (no smartOptions are generated, slot 3 is irrelevant).
  if (params.mode !== 'light') {
    sections.push(`\n${formatSlot3ModeEn(params.showTopicSwitch ?? false)}`);
  }

  // 5. Conversation phase guidance — at the BOTTOM (changes at message 4, 8)
  sections.push(formatConversationPhaseEn(params.conversationHistory?.length || 0));

  return sections.join('\n');
}
