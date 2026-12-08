// ============================================
// Whiteboard Story Types
// Generate stories directly from whiteboard conversations
// ============================================

import { z } from 'zod';
import type { TemperaturePreset, ReasoningEffort } from './model-config.types';
import type { ConversationMessage } from './whiteboard.types';

// ============================================
// SECTION COUNT CONFIGURATION
// ============================================

/** Exact section count (1-10) chosen by the user. */
export type WhiteboardSectionCount = number;

/** @deprecated Use WhiteboardSectionCount (number) instead. Kept for DB backward compatibility. */
export type WhiteboardStoryLength = 'very-short' | 'short' | 'medium' | 'long' | 'epic';

/** Semantic groups for UI display — maps a group label to the section counts it contains. */
export const SECTION_COUNT_GROUPS = [
  { labelKey: 'whiteboard.story.length.veryShort', counts: [1, 2] },
  { labelKey: 'whiteboard.story.length.short', counts: [3, 4] },
  { labelKey: 'whiteboard.story.length.medium', counts: [5, 6] },
  { labelKey: 'whiteboard.story.length.long', counts: [7, 8] },
  { labelKey: 'whiteboard.story.length.epic', counts: [9, 10, 11] },
  { labelKey: 'whiteboard.story.length.saga', counts: [12, 13, 14, 15, 16, 17, 18, 19, 20] },
] as const;

/** Valid section count range. */
export const MIN_SECTION_COUNT = 1;
export const MAX_SECTION_COUNT = 20;
export const DEFAULT_SECTION_COUNT = 5;

// ============================================
// SECTION DENSITY CONFIGURATION
// ============================================

export type SectionDensity = 'nano' | 'micro' | 'minimal' | 'compact' | 'standard' | 'detailed' | 'rich';

// ============================================
// CONCEPT TYPES — Zod schemas as single source of truth
// ============================================
//
// The TypeScript interfaces are derived via `z.infer` so schema
// changes propagate automatically. Two consumer-facing exports:
//   - `WhiteboardStoryConcept`        — Char fields optional (default;
//                                       used by DB-read paths, since the
//                                       fields are stripped before storage).
//   - `WhiteboardStoryConceptLLMOutput` — Char fields required (used by
//                                       the generate-story-concept
//                                       UseCase to validate fresh LLM
//                                       output via safeParse).
// Validators (`whiteboardStoryConceptLLMOutputSchema.safeParse(...)`) are
// the runtime contract; manual if-chain validation is gone.
// ============================================

const whiteboardStorySectionSchema = z.object({
  index: z.number(),
  title: z.string(),
  outline: z.string(), // 2-3 sentences for generation context
});

const mainCharacterSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  traits: z.array(z.string()),
  species: z.string().optional(),
  gender: z.string().optional(),
  appearance: z.string().optional(),
  speakingStyle: z.string().min(1), // how this character speaks (childlike, ironic, terse, ...)
});

const supportingCharacterSchema = z.object({
  name: z.string().min(1),
  role: z.string().min(1),
  description: z.string().min(1), // symmetry with mainCharacter
  traits: z.array(z.string()).min(1),
  species: z.string().optional(),
  gender: z.string().optional(),
  appearance: z.string().optional(),
  speakingStyle: z.string().min(1),
});

/**
 * Base schema with character fields optional.
 *
 * Canonical character data lives in `cnt_entities` via
 * `cnt_book_entities`. The character fields here are LLM-output shape —
 * the generate-story-concept UseCase emits them (validated as required
 * in createResult via `whiteboardStoryConceptLLMOutputSchema`), then the
 * whiteboardStoryPhase persists them into `cnt_entities` and wipes them
 * before storing the concept. So when a concept is *read* from the DB,
 * both fields are absent — hence optional in the base schema.
 *
 * Readers MUST use `loadBookCharacterDetails(bookId)` /
 * `useBookCharacters(bookId)`. The Section-Writing-Phase passes
 * `CharacterDetail[]` directly to the section UseCase — no concept mutation.
 */
export const whiteboardStoryConceptSchema = z.object({
  title: z.string().min(1),

  /** Genre — what category of story this is. */
  genre: z.object({
    name: z.string().min(1),        // e.g. "Urban Fantasy", "Cozy Mystery"
    description: z.string().min(1), // 1-2 sentences describing genre conventions
  }),

  /** Plot — premise plus explicit must-include moments extracted from brainstorming. */
  plot: z.object({
    premise: z.string().min(1),                 // 2-3 sentences summarizing the core idea
    keyMoments: z.array(z.string().min(1)).min(1), // 3-15 explicit plot elements
  }),

  setting: z.object({
    name: z.string().min(1),
    description: z.string().min(1),
    atmosphere: z.string().min(1),
    visualAesthetic: z.string().optional(), // e.g. "medieval fantasy", "futuristic sci-fi"
  }),

  /**
   * Narrative style guide — passed down to section prompts (static prefix)
   * for consistency across all sections.
   */
  narrativeStyle: z.object({
    tone: z.string().min(1),                // mood/atmosphere
    perspective: z.string().min(1),         // 1st/3rd person, POV mode (incl. multi-POV)
    narrativeTechnique: z.string().min(1),  // linear / in medias res / episodic
    temporalStructure: z.string().min(1),   // chronological / flashbacks / time jumps
    tense: z.string().min(1),               // past / present / mixed
    linguisticStyle: z.string().min(1),     // modern, archaic, blunt, lyrical
    sentenceComplexity: z.string().min(1),  // short / varied / nested
  }),

  /** Writing guidance — directives for section generation. */
  writingGuidance: z.object({
    descriptionDensity: z.string().min(1),  // sparse / balanced / atmospheric
    avoidances: z.string().min(1),          // negative list (clichés, gore, kitsch)
  }),

  mainCharacter: mainCharacterSchema.optional(),
  supportingCharacters: z.array(supportingCharacterSchema).optional(),

  sections: z.array(whiteboardStorySectionSchema).min(1),
});

/**
 * Strict variant for LLM-output validation: character fields are required.
 *
 * Usage: `whiteboardStoryConceptLLMOutputSchema.safeParse(parsed)` returns
 * an issues array with field-paths when the LLM drops a field.
 */
export const whiteboardStoryConceptLLMOutputSchema =
  whiteboardStoryConceptSchema.required({
    mainCharacter: true,
    supportingCharacters: true,
  });

export type WhiteboardStorySection = z.infer<typeof whiteboardStorySectionSchema>;
export type WhiteboardStoryConcept = z.infer<typeof whiteboardStoryConceptSchema>;
export type WhiteboardStoryConceptLLMOutput = z.infer<typeof whiteboardStoryConceptLLMOutputSchema>;

// ============================================
// GENERATED SECTION TYPES
// ============================================

export interface GeneratedWhiteboardSection {
  index: number;
  title: string;
  content: string;
  wordCount: number;
}

export interface GeneratedWhiteboardStory {
  concept: WhiteboardStoryConcept;
  sections: GeneratedWhiteboardSection[];
  totalWordCount: number;
  generatedAt: string;
}

// ============================================
// BOOK METADATA
// ============================================

export interface WhiteboardStoryConfig {
  sectionCount: number;
  sectionDensity: SectionDensity;
  /** Dialog density 0-100 (% dialogue vs narration) used at generation time */
  dialogDensity?: number;
  sourceSessionId: string;
  concept: WhiteboardStoryConcept;
  generatedAt: string;
  /** @deprecated Kept for backward compatibility with existing DB data. */
  selectedLength?: WhiteboardStoryLength;
}

export interface WhiteboardStoryBookMetadata {
  creationMode: 'whiteboard-story';
  whiteboardStoryConfig?: WhiteboardStoryConfig;
  whiteboardStoryDraft?: WhiteboardStoryDraft;
}

// ============================================
// DRAFT TYPE (for persistence during flow)
// ============================================

export type WhiteboardStoryDraftStatus =
  | 'configuring'
  | 'previewingConcept'
  | 'generatingSections';

export interface WhiteboardStoryDraft {
  status: WhiteboardStoryDraftStatus;
  sectionCount?: number;
  sectionDensity?: SectionDensity;
  /** Dialog density 0-100 used at generation time */
  dialogDensity?: number;
  concept?: WhiteboardStoryConcept;
  currentSectionIndex?: number;
  totalSections?: number;
  sourceSessionId: string;
  updatedAt: string;
  /** @deprecated Kept for backward compatibility with existing DB data. */
  selectedLength?: WhiteboardStoryLength;
}

// ============================================
// LOAD RESULT TYPES (discriminated union)
// ============================================

export type WhiteboardStoryLoadResult =
  | { type: 'new' }
  | { type: 'draft'; draft: WhiteboardStoryDraft }
  | {
      type: 'completed';
      config: WhiteboardStoryConfig;
      sections: GeneratedWhiteboardSection[];
    };

// ============================================
// API REQUEST/RESPONSE TYPES
// ============================================

export interface GenerateConceptRequest {
  conversationHistory: ConversationMessage[];
  sectionCount: number;
  sectionDensity?: SectionDensity;
  /** Dialog density 0-100 (% dialogue vs narration) */
  dialogDensity?: number;
  bookType: string;
  bookLanguage: 'de' | 'en';
  model?: string;
  temperaturePreset?: TemperaturePreset; // 'balanced' | 'creative' | 'wild'
  reasoningEffort?: ReasoningEffort;
  bookId?: string; // For quota tracking
}

export interface GenerateConceptResponse {
  success: boolean;
  data: {
    concept: WhiteboardStoryConcept;
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
  quotaInfo: {
    creditsUsed: number;
    creditsRemaining: number;
    costDollars: number;
  };
  timestamp: string;
}

export interface GenerateSectionsRequest {
  concept: WhiteboardStoryConcept;
  bookId: string;
  bookLanguage: 'de' | 'en';
  bookType: string;
  sectionCount: number;
  sectionDensity?: SectionDensity;
  /** Dialog density 0-100 (% dialogue vs narration) */
  dialogDensity?: number;
  sessionId: string;
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
}

export interface GenerateSectionsResponse {
  success: boolean;
  data: {
    sections: GeneratedWhiteboardSection[];
    totalWordCount: number;
    bookId: string;
    model: string;
  };
  quotaInfo: {
    totalCreditsUsed: number;
    creditsRemaining: number;
    perSectionCosts: number[];
  };
  timestamp: string;
}
