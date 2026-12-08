/**
 * TTI API Request/Response Types
 *
 * HTTP API contracts for all illustration endpoints.
 * Imports: tti.character.types, tti.scene.types, tti.moment.types, model-config.types
 *
 * @see tti.usecase.types.ts for UseCase input/result types
 */

import type { IllustrationCharacter } from './tti.character.types';
import type { SceneLocation } from './tti.scene.types';
import type { SectionMoment } from './tti.moment.types';
import type { TemperaturePreset, ReasoningEffort } from './model-config.types';

// ============================================
// API REQUEST TYPES
// ============================================

/**
 * Request body for POST /api/ai/illustration/extract-section-moments
 */
export interface ExtractSectionMomentsApiRequest {
  bookId: string;
  sectionId: string;
  section: {
    title: string;
    content: string;
  };
  sectionIndex: number;
  totalSections: number;
  /** Available characters for moment-character linking */
  characters: Array<{ id: string; name: string }>;
  storyTitle: string;
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
}

/**
 * Request body for POST /api/ai/illustration/generate-moment-prompt
 */
export interface GenerateMomentImagePromptApiRequest {
  bookId: string;
  /** The moment description from ExtractSectionMomentsUseCase */
  momentDescription: string;
  /** Key visual elements (optional) */
  visualElements?: string[];
  /** Structured scene location (stage/background) including persistent elements (optional) */
  sceneLocation?: SceneLocation;
  /** Mood/atmosphere (optional) */
  mood?: string;
  /** Characters with their visual descriptions */
  characters: Array<{
    name: string;
    visualDescription: string;
  }>;
  /** Story title for context (optional) */
  storyTitle?: string;
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
}

/**
 * Request body for POST /api/ai/illustration/extract-characters
 */
export interface ExtractCharactersApiRequest {
  bookId: string;
  storyTitle: string;
  premise: string;
  sections: Array<{
    title: string;
    content: string;
  }>;
  /** Existing characters from entities (Book Creator) */
  existingCharacters?: Array<{
    id: string;
    name: string;
    description?: string;
    traits?: string[];
  }>;
  /** Conversation context (Whiteboard) */
  conversationContext?: string;
  /** Source workflow */
  source: 'mira-cards' | 'whiteboard' | 'book-creator';
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
}

// ============================================
// API RESPONSE TYPES
// ============================================

/**
 * Base quota info returned by illustration API responses
 */
export interface IllustrationQuotaInfo {
  creditsUsed: number;
  creditsRemaining: number;
  costDollars: number;
}

/**
 * Response for POST /api/ai/illustration/extract-protagonist
 */
export interface ExtractProtagonistApiResponse {
  success: boolean;
  data: {
    character: IllustrationCharacter;
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
  quotaInfo: IllustrationQuotaInfo;
}

/**
 * Response for POST /api/ai/illustration/extract-section-moments
 */
export interface ExtractSectionMomentsApiResponse {
  success: boolean;
  data: {
    moments: SectionMoment[];
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
  quotaInfo: IllustrationQuotaInfo;
}

/**
 * Response for POST /api/ai/illustration/generate-moment-prompt
 */
export interface GenerateMomentImagePromptApiResponse {
  success: boolean;
  data: {
    /** The optimized, narrative TTI prompt (WITHOUT character reference header) */
    prompt: string;
    /** Character names mentioned in the prompt */
    mentionedCharacters: string[];
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
  quotaInfo: IllustrationQuotaInfo;
}

/**
 * Response for POST /api/ai/illustration/extract-characters
 */
export interface ExtractCharactersApiResponse {
  success: boolean;
  data: {
    characters: IllustrationCharacter[];
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
  quotaInfo: IllustrationQuotaInfo;
}
