/**
 * Adaptive Ideation AI Messages (Phase 1)
 * Type definitions, persona exports, and message builders.
 * Multilingual support: DE/EN based on language parameter.
 */

import { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';
import { BookType } from '@/shared/config/book-types.config';
import type { WhiteboardSeriesContextData } from '@/lib/hooks/useWhiteboardSeriesContext';

// Import localized prompt builders
import {
  buildSystemMessageDe,
  buildEpisodeSystemMessageDe,
  buildUserMessageDe,
  beiNullSystemMessageDe,
  loseIdeeSystemMessageDe,
  klareIdeeSystemMessageDe,
} from '../de/whiteboard/adaptive-ideation';
import {
  buildSystemMessageEn,
  buildEpisodeSystemMessageEn,
  buildUserMessageEn,
  beiNullSystemMessageEn,
  loseIdeeSystemMessageEn,
  klareIdeeSystemMessageEn,
} from '../en/whiteboard/adaptive-ideation';

/**
 * User type for adaptive persona selection - English keys, labels via i18n
 */
export type UserType = 'no_idea' | 'vague_idea' | 'clear_idea';

/**
 * Adaptive Ideation invocation mode.
 *
 * - `full`: User-facing whiteboard chat. Builds the full system prompt (incl.
 *   the ~200-line slot-rules block) and asks the model to produce 3 smartOptions.
 * - `light`: AI-to-AI pipeline calls (e.g. whiteboardStoryPhase). Skips the
 *   smartOptions slot-rules block, the persona's smartOptions sub-block, and
 *   the Slot 3 user-message indicator. The JSON contract drops the smartOptions
 *   field entirely. Saves ~1 000 input tokens + ~50 output tokens per turn.
 */
export type AdaptiveIdeationMode = 'full' | 'light';

/**
 * Expected JSON response format from Phase 1 (AdaptiveIdeation)
 */
export interface AdaptiveIdeationResponse {
  assistantMessage: string;
  smartOptions: string[];
  readinessScore: number;
}

// Re-export persona messages (German as default for backward compatibility)
export const beiNullSystemMessage = beiNullSystemMessageDe;
export const loseIdeeSystemMessage = loseIdeeSystemMessageDe;
export const klareIdeeSystemMessage = klareIdeeSystemMessageDe;

// Also export language-specific versions
export {
  beiNullSystemMessageDe,
  loseIdeeSystemMessageDe,
  klareIdeeSystemMessageDe,
  beiNullSystemMessageEn,
  loseIdeeSystemMessageEn,
  klareIdeeSystemMessageEn,
};

// ======================================
// MESSAGE BUILDERS (Multilingual)
// ======================================

const PERSONA_MESSAGES_DE: Record<UserType, string> = {
  no_idea: beiNullSystemMessageDe,
  vague_idea: loseIdeeSystemMessageDe,
  clear_idea: klareIdeeSystemMessageDe,
};

const PERSONA_MESSAGES_EN: Record<UserType, string> = {
  no_idea: beiNullSystemMessageEn,
  vague_idea: loseIdeeSystemMessageEn,
  clear_idea: klareIdeeSystemMessageEn,
};

/**
 * Build STATIC system message for adaptive ideation
 * Uses localized prompt based on language parameter.
 *
 * NOTE: showTopicSwitch was removed from this function to keep the system message
 * byte-stable across all requests. This enables Gemini implicit caching (prefix match).
 * The Slot 3 mode (topic-switch vs deepening) is now controlled via the USER message.
 *
 * @param userType - The user persona type (no_idea, vague_idea, clear_idea)
 * @param language - Language name ('Deutsch', 'English', etc.) - defaults to 'Deutsch'
 * @param bookType - Optional book type for tailored guidance (children's book vs novel etc.)
 * @param targetAgeGroup - Optional age group for children's book age-specific guidance
 * @param mode - 'full' for user-facing chat, 'light' for AI-to-AI pipeline calls
 *   (skips the smartOptions slot-rules block + uses the light JSON contract)
 * @returns Fully assembled system message
 */
export function buildSystemMessage(
  userType: UserType,
  language: string = 'Deutsch',
  bookType?: BookType,
  targetAgeGroup?: string,
  mode: AdaptiveIdeationMode = 'full'
): string {
  // Use English prompts if language contains 'English', otherwise German
  const isEnglish = language.toLowerCase().includes('english');

  return isEnglish
    ? buildSystemMessageEn(userType, bookType, targetAgeGroup, mode)
    : buildSystemMessageDe(userType, bookType, targetAgeGroup, mode);
}

/**
 * Parameters for building user message
 */
export interface UserMessageParams {
  currentMessage: string;
  conversationHistory: ConversationMessage[];
  context: WhiteboardContext;
  language?: string;
  /** Controls Slot 3 mode — moved here from system message for cache stability */
  showTopicSwitch?: boolean;
  /** Light mode skips the Slot 3 mode indicator (no smartOptions are generated). */
  mode?: AdaptiveIdeationMode;
}

/**
 * Build STATIC system message for episode brainstorming
 * Uses localized prompt based on language parameter.
 * Replaces the generic system message when brainstorming a series episode.
 *
 * NOTE: showTopicSwitch removed — controlled via user message for cache stability.
 *
 * @param mode - 'full' for user-facing chat, 'light' for AI-to-AI pipeline calls
 */
export function buildEpisodeSystemMessage(
  seriesContext: WhiteboardSeriesContextData,
  language: string = 'Deutsch',
  bookType?: BookType,
  targetAgeGroup?: string,
  mode: AdaptiveIdeationMode = 'full'
): string {
  const isEnglish = language.toLowerCase().includes('english');

  return isEnglish
    ? buildEpisodeSystemMessageEn(seriesContext, bookType, targetAgeGroup, mode)
    : buildEpisodeSystemMessageDe(seriesContext, bookType, targetAgeGroup, mode);
}

/**
 * Build DYNAMIC user message for adaptive ideation
 * Uses localized prompt based on language parameter.
 *
 * @param params - Parameters including currentMessage, conversationHistory, context, language, showTopicSwitch and mode
 * @returns Fully assembled user message
 */
export function buildUserMessage(params: UserMessageParams): string {
  const isEnglish = params.language?.toLowerCase().includes('english') ?? false;

  return isEnglish
    ? buildUserMessageEn({
        currentMessage: params.currentMessage,
        conversationHistory: params.conversationHistory,
        context: params.context,
        showTopicSwitch: params.showTopicSwitch,
        mode: params.mode,
      })
    : buildUserMessageDe({
        currentMessage: params.currentMessage,
        conversationHistory: params.conversationHistory,
        context: params.context,
        showTopicSwitch: params.showTopicSwitch,
        mode: params.mode,
      });
}
