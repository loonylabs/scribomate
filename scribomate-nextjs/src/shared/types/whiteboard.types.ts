// src/shared/types/whiteboard.types.ts
// Ported from Express backend - whiteboard types for Phase 1 adaptive ideation

/**
 * Core Types for Whiteboard Feature - Shared between Frontend and Backend
 * Supports 3-phase workflow: Strategy Selection -> Adaptive Ideation -> Extraction
 *
 * IMPORTANT: Internal keys are always English (camelCase).
 * LLM communication uses locale-specific keys via EntityTransformer.
 */

import type { WhiteboardStoryConcept } from './whiteboard-story.types';

/* ========== Enums ========== */

/**
 * Entry strategies for Phase 0 (Strategy Selection)
 */
export enum EntryStrategy {
  Dialog = 'dialog',
  Decomposition = 'decomposition',
  WildIdeas = 'wild_ideas'
}

/**
 * Workflow phases for the whiteboard system
 */
export enum WhiteboardPhase {
  Phase0 = 'phase0',
  Phase1 = 'phase1',
  Phase2 = 'phase2',
  Complete = 'complete'
}

/* ========== Entity Definitions ========== */

export interface Genre {
  name: string;
  description: string;
  coreElements: string[];
}

export interface SettingAtmosphere {
  mood: string;
  sensoryDetails: string[];
  thematicElements: string[];
}

export interface Setting {
  name: string;
  description: string;
  location?: string;
  timePeriod?: string;
  atmosphere?: SettingAtmosphere;
}

export interface Audience {
  name: string;
  description: string;
  parentGroup?: string;
  ageRange?: string;
  needs?: string[];
  preferences?: string[];
  dislikes?: string[];
  intellectLevel?: string;
  interests?: string[];
}

export interface Plot {
  name: string;
  description: string;
  keyMoments: string[];
}

export interface CharacterRelationships {
  family?: string;
  friends?: string;
  rivals?: string;
}

export interface Character {
  name: string;
  description: string;
  appearance?: string;
  strengths?: string[];
  weaknesses?: string[];
  selfImage?: string;
  relationships?: CharacterRelationships;
  specialty?: string;
  speakingStyle?: string;
}

export interface NarrativeImpact {
  readerExperience: string;
  narrativeStrengths: string[];
  challenges: string[];
}

export interface NarrativeStyleElements {
  dialoguePortion: string;
  dialogueStyle: string;
  linguisticStyle: string;
  sentenceComplexity: string;
  rhythm: string;
}

export interface Narrative {
  name: string;
  description: string;
  narrativeTechnique: string;
  temporalStructure: string;
  perspective: string;
  impact?: NarrativeImpact;
  styleElements?: NarrativeStyleElements;
}

export interface Section {
  name: string;
  description: string;
}

/* ========== Unified Whiteboard Context ========== */

export interface WhiteboardContext {
  genre?: Genre;
  setting?: Setting;
  audience?: Audience;
  plot?: Plot;
  narrative?: Narrative;
  characters?: Character[];
  sections?: Section[];
  userIdea?: string;
  notes?: string[];
  bookTypeContext?: string;
  [key: string]: unknown;
}

/* ========== Conversation Types ========== */

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  metadata?: {
    smartOptions?: string[];
    readinessScore?: number;
  };
}

export interface ExtractedPrompts {
  genrePrompt: string;
  worldLorePrompt: string;
  settingPrompt: string;
  audiencePrompt: string;
  plotPrompt: string;
  narrativePrompt: string;
  stylePrompt: string;
  characterPrompts: string[];
  sectionPrompt: string;
  suggestedTitle?: string;
}

export interface ExtractedPromptsPartial {
  genrePrompt?: string;
  worldLorePrompt?: string;
  settingPrompt?: string;
  audiencePrompt?: string;
  plotPrompt?: string;
  narrativePrompt?: string;
  stylePrompt?: string;
  characterPrompts?: string[];
  sectionPrompt?: string;
  suggestedTitle?: string;
}

/* ========== Session Data (JSONB) ========== */

/**
 * SessionData represents the consolidated session_data JSONB column in sess_whiteboard.
 * All 11 former individual columns are now stored as camelCase keys in this object.
 * Exported for use by the repository layer.
 */
export interface SessionData {
  entryStrategy?: 'dialog' | 'decomposition' | 'wild_ideas';
  conversationHistory: ConversationMessage[];
  readinessScore: number;
  smartOptions: string[];
  extractedPrompts: ExtractedPromptsPartial | null;
  context: WhiteboardContext;
  decompositionTags: string[];
  messagesSinceTopicSwitch: number;
  navigatedAt?: string;
  lastNavigatedTo?: string;
  /** AI-generated story intelligence metadata */
  storyIntelligence?: StoryIntelligenceData;
}

/* ========== Session State ========== */

/**
 * WhiteboardStory State for in-session story generation flow.
 * Tracks the multi-step flow from length selection to complete story.
 */
export type WhiteboardStoryStatus =
  | 'idle'
  | 'configuring'
  | 'generatingConcept'
  | 'previewingConcept'
  | 'generatingSections'
  | 'complete'
  | 'error';

export interface WhiteboardStoryState {
  status: WhiteboardStoryStatus;
  sectionCount?: number;
  sectionDensity?: 'nano' | 'micro' | 'minimal' | 'compact' | 'standard' | 'detailed' | 'rich';
  /**
   * Direct reference to the canonical schema. Type-only cycle with
   * whiteboard-story.types is fine (TS strips type imports at runtime).
   */
  concept?: WhiteboardStoryConcept;
  generatedSections?: { index: number; title: string; content: string; wordCount: number }[];
  currentSectionIndex?: number;
  totalSections?: number;
  error?: string;
  generatedAt?: string;
  bookId?: string;
  /** @deprecated Kept for backward compatibility with existing session data. */
  selectedLength?: 'very-short' | 'short' | 'medium' | 'long' | 'epic';
}

export interface WhiteboardSessionState {
  dbId?: string;          // Database UUID (sess_whiteboard.id) - set after persistence
  sessionId: string;
  linkedBookId?: string;  // Book this session belongs to (for multi-book support)
  context: WhiteboardContext;
  entryStrategy?: EntryStrategy | 'dialog' | 'decomposition' | 'wild_ideas';
  decompositionTags?: string[];
  bookLanguage?: 'de' | 'en';  // Language for AI responses
  conversationHistory?: ConversationMessage[];
  smartOptions?: string[];
  messagesSinceTopicSwitch?: number;
  readinessScore?: number;
  extractedPrompts?: ExtractedPromptsPartial;
  currentPhase?: WhiteboardPhase | 'phase0' | 'phase1' | 'phase2' | 'complete';
  startedAt: string;       // Mapped from created_at in DB
  lastSavedAt: string;     // Mapped from updated_at in DB
  isComplete: boolean;
  lastNavigatedTo?: string;
  navigatedAt?: string;
  // Story Intelligence — AI-generated metadata & ratings
  storyIntelligence?: StoryIntelligenceData;
}

// =============================================================================
// Story Intelligence Types
// =============================================================================

/** At what stage of the session the intelligence was evaluated */
export type StoryIntelligenceStage = 'brainstorming' | 'concept' | 'full-story';

/** Descriptive dimension scores (1-5). Low/High describes the nature, not quality. */
export interface StoryIntelligenceDimensions {
  /** Tension: 1 = calm/contemplative, 5 = breathless/cliffhanger */
  tension: number;
  /** Emotional depth: 1 = light/uncomplicated, 5 = complex/multi-layered */
  depth: number;
  /** Humor: 1 = serious/matter-of-fact, 5 = comedic/silly */
  humor: number;
  /** Degree of fantasy: 1 = realistic/grounded, 5 = fantastical/surreal */
  fantasy: number;
  /** Pace: 1 = slow/meditative, 5 = fast/action-driven */
  pace: number;
  /** Moral/message: 1 = implicit/open, 5 = explicit/didactic */
  moralExplicitness: number;
}

export interface StoryIntelligenceData {
  generatedAt: string;
  /** What was available in the session when evaluated */
  evaluatedAtStage: StoryIntelligenceStage;
  /** e.g. "Fantasy", "Sachbuch" (non-fiction), "Krimi" (crime) — LLM output in book language */
  genre: string;
  /** e.g. "7-10", "Erwachsene" (adults), "Alle Altersgruppen" (all ages) */
  ageGroup: string;
  /** Overall quality rating 1-10 (10 = excellent) — primary filter dimension */
  overallRating: number;
  dimensions: StoryIntelligenceDimensions;
  /** One concise sentence of critique on the current state of the story */
  critique?: string;
  /** One concise, concrete suggestion on how to push the story towards greatness */
  improvementSuggestion?: string;
}
