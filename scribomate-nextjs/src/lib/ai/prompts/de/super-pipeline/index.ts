/**
 * German Super-Pipeline Prompts Index
 *
 * Central export for all German AI-Assistant super-pipeline prompts.
 *
 * @module lib/ai/prompts/de/super-pipeline
 */

// Layer 1: Intent Detection
export {
  LAYER_1_INTENT_DETECTION_SYSTEM_MESSAGE_DE,
  LAYER_1_INTENT_DETECTION_USER_TEMPLATE_DE,
} from './layer-1-intent-detection.prompts';

// Layer 2: Context Gathering
export {
  LAYER_2_CONTEXT_GATHERING_SYSTEM_MESSAGE_DE,
  LAYER_2_CONTEXT_GATHERING_USER_TEMPLATE_DE,
} from './layer-2-context-gathering.prompts';

// Layer 3: Problem Solving
export {
  LAYER_3_PROBLEM_SOLVING_SYSTEM_MESSAGE_DE,
  LAYER_3_PROBLEM_SOLVING_USER_TEMPLATE_DE,
  formatConversationHistoryDe,
  buildUserMessageDe,
} from './layer-3-problem-solving.prompts';
export type {
  ConversationMessageDe,
  UserMessageParamsDe,
} from './layer-3-problem-solving.prompts';
