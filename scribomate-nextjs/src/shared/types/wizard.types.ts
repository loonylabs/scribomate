// src/shared/types/wizard.types.ts
/**
 * Shared type definitions for the Section Wizard workflow
 *
 * Flow: Beats → Drafts → Critique → Rewrite (iterative) → Summary
 * - SectionBeat: Narrative structure for a section
 * - SectionDraft: Initial draft based on a beat (gets rewritten iteratively)
 * - ReflectionFeedback: Quality analysis and improvement suggestions
 * - PolishedSection: DEPRECATED - No longer used in wizard (draft gets overwritten instead)
 */

/**
 * Narrative beat for a section
 * Defines the structural elements of a section (goal, conflict, turn)
 */
export interface SectionBeat {
  id: string;
  goal: string;          // What this section should achieve
  conflict: string;      // Central tension/conflict
  turn: string;          // Turning point/development
  contentBullets: string[];  // Detailed action points (4-6 word sentences) describing chronological plot
  transition?: string;   // Planned transition to next section
  location?: string;
  characters?: string[];

  // Scene-specific style dimensions (override global Narrative/Style defaults)
  scenePacing?: string;      // Pacing for this specific scene
  sceneDetailLevel?: string; // Detail level for this scene
  sceneEmotionalTone?: string;    // Emotional tone for this scene
  sceneApproach?: string;    // Writing approach for this scene
  sceneFocus?: string;       // Primary focus of this scene
  sceneProseStyle?: string;  // Prose style for this scene (sentence structure, language rhythm, vocabulary)
}

/**
 * Initial draft generated from a beat
 */
export interface SectionDraft {
  id: string;
  title: string;
  content: string;
  basedOnSuggestion?: string; // Optional: which suggestion was chosen
  approach: string;           // Writing approach (character/action/atmosphere)
  generatedAt: string;

  // Refinement tracking (for iterative improvement)
  refinementHistory?: {
    iterationCount: number;
    lastRefinedAt: string;
    qualityProgression: number[];  // Array of scores over iterations
    focusCategories?: string[];    // Which categories were improved each iteration
  };

  // Legacy feedback (deprecated - use CritiqueCategoryResult instead)
  reflectionFeedback?: ReflectionFeedback;

  // Optional: Track which category was focused on for this rewrite
  focusCategory?: string;

  // Optional: Track which sentences were modified during rewrite (format: "alt: ... --> neu: ...")
  modifiedSentences?: string[];
}

/**
 * Polished version of a draft
 * @deprecated No longer used in Section Wizard workflow.
 * The wizard now uses an iterative critique→rewrite process that overwrites the draft.
 * Use SectionDraft + ReflectionFeedback instead.
 * Kept for backward compatibility with existing data.
 */
export interface PolishedSection {
  id: string;
  title: string;
  content: string;
  basedOnDraft: string;       // Draft ID this polish is based on
  basedOnSuggestion?: string;
  userPrompt?: string;        // User feedback for polish
  polishedAt: string;
}

/**
 * Beat suggestion with creative approach
 * Used when presenting multiple beat options to the user
 */
export interface BeatSuggestion {
  id: string;
  description: string;   // What makes this suggestion unique and what focus it has
  beat: SectionBeat;     // Single beat for this section (1:1)
}

/**
 * @deprecated Use SectionDraft instead. Kept for backward compatibility.
 */
export type PageDraft = SectionDraft;

/**
 * @deprecated Use PolishedSection instead. Kept for backward compatibility.
 */
export type PolishedPage = PolishedSection;

/**
 * Quality feedback from reflection/analysis stage
 * @deprecated Use CritiqueCategoryResult instead for granular feedback
 * Kept for backward compatibility with existing data.
 */
export interface ReflectionFeedback {
  styleIssues: string[];
  repetitionIssues: string[];
  logicIssues: string[];
  suggestions: string[];
  overallScore: number;
  strengths?: string[];
  improvements?: string[];
}

/**
 * Critique category result for granular quality analysis
 * Each category represents a specific quality dimension
 */
export interface CritiqueCategoryResult {
  id: string;
  category: 'wordVariety' | 'sentenceStructure' | 'logicFlow' | 'transitions' | 'characterConsistency';
  categoryLabel: string;    // Display name (e.g., "Wortvielfalt")
  score: number;            // 1-10 quality score
  issues: string[];         // Specific problems found
  examples: string[];       // Quotes from text demonstrating issues
  explanation: string;      // Why this score
  suggestions: string[];    // How to improve
  analyzedAt: string;       // ISO timestamp
}

/**
 * Summary of a completed section
 * Used for context continuity across sections
 */
export interface SectionSummary {
  sectionId?: string;
  sectionName?: string;
  sectionNr?: number;
  hasData?: boolean;
  pageTitle?: string;

  // Metadata fields for context
  characters?: string[];
  locations?: string[];
  timeframe?: string;
  plotProgression?: string;
  newInformation?: string;
  importantDetails?: string;
  continuityNotes?: string;
  mood?: string;
}