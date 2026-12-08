/**
 * English Super-Pipeline Prompts Index
 *
 * Central export for all English AI-Assistant super-pipeline prompts.
 *
 * @module lib/ai/prompts/en/super-pipeline
 */

// Layer 1: Intent Detection
export {
  LAYER_1_INTENT_DETECTION_SYSTEM_MESSAGE_EN,
  LAYER_1_INTENT_DETECTION_USER_TEMPLATE_EN,
} from './layer-1-intent-detection.prompts';

// Layer 2: Context Gathering
export {
  LAYER_2_CONTEXT_GATHERING_SYSTEM_MESSAGE_EN,
  LAYER_2_CONTEXT_GATHERING_USER_TEMPLATE_EN,
} from './layer-2-context-gathering.prompts';

// Layer 3: Problem Solving
export {
  LAYER_3_PROBLEM_SOLVING_SYSTEM_MESSAGE_EN,
  LAYER_3_PROBLEM_SOLVING_USER_TEMPLATE_EN,
  formatConversationHistoryEn,
  buildUserMessageEn,
} from './layer-3-problem-solving.prompts';
export type {
  ConversationMessageEn,
  UserMessageParamsEn,
} from './layer-3-problem-solving.prompts';
