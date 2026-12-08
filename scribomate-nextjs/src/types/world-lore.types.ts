/**
 * WorldLore Types
 *
 * Types for world-level consistency data (lore) that enables consistent
 * world-building across multiple episodes in a series.
 *
 * WorldLore is stored in cnt_worlds.world_data JSONB column.
 *
 * @since WorldLore Feature - Enhanced World Building
 */

// ============================================================================
// Constants
// ============================================================================

/**
 * Lore validation score thresholds and limits.
 * Used for determining status display colors and clamping values.
 */
export const LORE_VALIDATION = {
  /** Minimum possible consistency score */
  SCORE_MIN: 0,
  /** Maximum possible consistency score */
  SCORE_MAX: 100,
  /** Default score when validation cannot be performed */
  SCORE_DEFAULT: 100,
  /** Score threshold for "success" status (green) - score >= this value */
  THRESHOLD_SUCCESS: 90,
  /** Score threshold for "warning" status (amber) - score >= this value but < SUCCESS */
  THRESHOLD_WARNING: 70,
  /** Below THRESHOLD_WARNING is "error" status (red) */
} as const;

/**
 * Input limits for WorldLore API endpoints.
 * Prevents excessive token usage and potential abuse.
 */
export const LORE_INPUT_LIMITS = {
  /** Maximum length for section content in extract-facts endpoint */
  MAX_SECTION_CONTENT_LENGTH: 50000,
  /** Maximum length for draft content in validate endpoint */
  MAX_DRAFT_CONTENT_LENGTH: 50000,
  /** Maximum number of rules per WorldLore */
  MAX_RULES: 50,
  /** Maximum number of places per WorldLore */
  MAX_PLACES: 50,
  /** Maximum number of facts per WorldLore */
  MAX_FACTS: 500,
} as const;

// ============================================================================
// Category Types
// ============================================================================

/**
 * Categories for world rules (constraints that govern the world).
 */
export type LoreRuleCategory = 'magic' | 'physics' | 'society' | 'technology' | 'other';

/**
 * Categories for extracted facts (discovered during writing).
 */
export type LoreFactCategory = 'name' | 'event' | 'relationship' | 'detail';

// ============================================================================
// Core Lore Elements
// ============================================================================

/**
 * A rule that governs the world (e.g., "Magic requires physical contact").
 */
export interface LoreRule {
  /** Unique identifier */
  id: string;
  /** The rule text */
  rule: string;
  /** Category of the rule */
  category: LoreRuleCategory;
  /** Whether this rule is immutable (core world rule that cannot be changed) */
  immutable: boolean;
}

/**
 * A significant place in the world.
 */
export interface LorePlace {
  /** Unique identifier */
  id: string;
  /** Name of the place */
  name: string;
  /** Description of the place */
  description: string;
}

/**
 * Source information for where a fact was discovered.
 */
export interface LoreFactSource {
  /** Episode number where fact was discovered */
  episodeNumber: number;
  /** Section title where fact was discovered (optional) */
  sectionTitle?: string;
}

/**
 * A fact discovered during writing (e.g., "Character X's mother is named Y").
 */
export interface LoreFact {
  /** Unique identifier */
  id: string;
  /** The fact text */
  fact: string;
  /** Category of the fact */
  category: LoreFactCategory;
  /** Source information for traceability */
  source: LoreFactSource;
}

/**
 * Naming conventions for consistency across the world.
 */
export interface LoreNamingConventions {
  /** Naming patterns for characters (e.g., "Nordic-inspired names") */
  characters?: string;
  /** Naming patterns for places (e.g., "Compound words ending in -heim") */
  places?: string;
}

// ============================================================================
// Main WorldLore Interface
// ============================================================================

/**
 * Complete world lore data stored in cnt_worlds.world_data.
 *
 * This is the source of truth for world-level consistency across all episodes.
 */
export interface WorldLore {
  /** Core premise of the world (high-level description) */
  premise: string;
  /** Rules that govern the world */
  rules: LoreRule[];
  /** Significant places in the world */
  places: LorePlace[];
  /** Naming conventions for consistency */
  namingConventions?: LoreNamingConventions;
  /** Facts discovered during writing (grows as stories are written) */
  facts: LoreFact[];
}

// ============================================================================
// Validation Types
// ============================================================================

/**
 * Types of lore conflicts that can be detected.
 */
export type LoreConflictType = 'rule_violation' | 'fact_contradiction' | 'naming_inconsistency';

/**
 * Severity of a lore conflict.
 */
export type LoreConflictSeverity = 'warning' | 'error';

/**
 * A single lore conflict detected during validation.
 */
export interface LoreConflict {
  /** Type of conflict */
  type: LoreConflictType;
  /** Severity level */
  severity: LoreConflictSeverity;
  /** Human-readable description of the conflict */
  description: string;
  /** ID of the related lore element (rule/fact) if applicable */
  relatedLoreId?: string;
  /** Suggested fix for the conflict */
  suggestion?: string;
}

/**
 * Result of validating content against world lore.
 */
export interface LoreValidationResult {
  /** Whether the content is consistent with world lore */
  isConsistent: boolean;
  /** Consistency score (0-100, higher is better) */
  consistencyScore: number;
  /** List of detected conflicts */
  conflicts: LoreConflict[];
}

// ============================================================================
// Extraction Types
// ============================================================================

/**
 * Result of extracting lore facts from written content.
 */
export interface ExtractedLoreFacts {
  /** Newly discovered facts to add to world lore */
  newFacts: LoreFact[];
  /** IDs of existing facts that were matched/referenced */
  matchedExisting: string[];
}

// ============================================================================
// Factory Functions
// ============================================================================

/**
 * Creates an empty WorldLore object.
 */
export function createEmptyWorldLore(): WorldLore {
  return {
    premise: '',
    rules: [],
    places: [],
    namingConventions: undefined,
    facts: [],
  };
}

/**
 * Creates a new LoreRule with a generated ID.
 */
export function createLoreRule(
  rule: string,
  category: LoreRuleCategory,
  immutable: boolean = false
): LoreRule {
  return {
    id: `rule-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    rule,
    category,
    immutable,
  };
}

/**
 * Creates a new LorePlace with a generated ID.
 */
export function createLorePlace(name: string, description: string): LorePlace {
  return {
    id: `place-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    name,
    description,
  };
}

/**
 * Creates a new LoreFact with a generated ID.
 */
export function createLoreFact(
  fact: string,
  category: LoreFactCategory,
  source: LoreFactSource
): LoreFact {
  return {
    id: `fact-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    fact,
    category,
    source,
  };
}

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Type guard for WorldLore.
 */
export function isWorldLore(data: unknown): data is WorldLore {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.premise === 'string' &&
    Array.isArray(obj.rules) &&
    Array.isArray(obj.places) &&
    Array.isArray(obj.facts)
  );
}

/**
 * Type guard for LoreValidationResult.
 */
export function isLoreValidationResult(data: unknown): data is LoreValidationResult {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.isConsistent === 'boolean' &&
    typeof obj.consistencyScore === 'number' &&
    Array.isArray(obj.conflicts)
  );
}
