/**
 * Model Availability Configuration
 *
 * Frontend-only configuration: model availability, defaults, tiers, temperature.
 * Split from usecase.config.ts to reduce vitest --changed cascade.
 *
 * Backend execution parameters (maxTokens, retries, retryTier) live in:
 * - usecase.config.illustration.ts
 * - usecase.config.book-creator.ts
 * - usecase.config.section-wizard.ts
 * - (or inline per-usecase via getUseCaseMaxTokens() override)
 */

import type { ReasoningEffort, TemperaturePreset, SimpleTier } from '@/shared/types/model-config.types';

// =============================================================================
// UseCase Type (Central Definition)
// =============================================================================

export type UseCase =
  // Book Creator - Planning & Ideation
  | 'generate-character'
  | 'generate-genre'
  | 'generate-setting'
  | 'generate-plot'
  | 'generate-narrative'
  | 'generate-audience'
  | 'generate-style'
  | 'generate-world-lore'
  // WorldLore - Consistency & Extraction
  | 'validate-lore-consistency'
  | 'extract-lore-facts'
  // Section Creator - Writing Pipeline
  | 'generate-section'
  | 'generate-beats'
  | 'generate-drafts'
  | 'generate-critique'
  | 'generate-rewrite'
  | 'generate-summary'
  | 'generate-title'
  | 'generate-compression'
  | 'generate-synonyms'
  // Whiteboard - Brainstorming & Extraction
  | 'whiteboard-chat'
  | 'whiteboard-decomposition'
  | 'whiteboard-wild-ideas'
  | 'whiteboard-extraction'
  | 'whiteboard-blurb'
  | 'whiteboard-story-intelligence'
  | 'whiteboard-story-preview'
  | 'generate-whiteboard-story-concept'
  | 'generate-whiteboard-story-section'
  | 'whiteboard-rename-entity'
  // Story Spark (Reimagined) — Pre-Pitch weaving for Cards mode + Tonight personalisation
  | 'weave-spark-pitch'
  // Illustration - Character Extraction
  | 'illustration-extract-characters'
  | 'illustration-translate-protagonist'
  | 'illustration-extract-section-moments'
  | 'illustration-discover-section-moment'
  | 'illustration-reassign-moment-location'
  | 'illustration-generate-moment-prompt'
  | 'illustration-generate-character-prompt'
  | 'illustration-interpolate-prompts'
  | 'illustration-describe-image'
  | 'illustration-analyze-moment-ref'
  | 'illustration-compose-moment-ref-prompt'
  // Series Manager - Episode Planning
  | 'generate-series-ideas'
  | 'generate-series-plot'
  | 'generate-book-summary'
  // SEO Metadata - Video Publishing
  | 'generate-book-seo-metadata'
  | 'generate-book-seo-tiktok'
  | 'generate-book-seo-instagram'
  | 'generate-series-seo-metadata'
  /**
   * @deprecated Episode SEO is now handled by Book SEO with series context.
   * Use 'generate-book-seo-metadata' with episodeId parameter instead.
   */
  | 'generate-episode-seo-metadata'
  // Video - TTV Generation
  | 'video-generate-moment-prompt'
  // Thumbnail - YouTube Thumbnail Generation
  | 'generate-thumbnail-prompt'
  | 'suggest-thumbnail-title'
  | 'suggest-thumbnail-subtitle'
  | 'extract-thumbnail-context'
  // Translation - Multi-Language Export
  | 'translate-section'
  | 'translate-book-title'
  // Agent - Autonomous Pipeline
  | 'agent-quality-gate'
  | 'agent-vision-quality-gate'
  | 'agent-video-director'
  | 'agent-scene-mapper'
  | 'agent-animation-director'
  | 'agent-conversation-reflection'
  // Cover Generation - EPUB Publishing
  | 'generate-cover-concept'
  | 'generate-cover-image'
  // Multi-Voice V2 - Dialog Parsing & Style Suggestion
  | 'parse-dialog'
  | 'suggest-segment-style-variants'
  | 'cast-book-characters'
  | 'extract-character-voice-phrase'
  // Character — Persona Extraction (schema-split: writes data.persona.*)
  | 'extract-character-persona'
  // Character — Persona Refine Pass-2 (Export-Studio character-extraction
  // pipeline; runs after Visual-extract to cover characters the section
  // writer invented post-concept and to refine the existing persona using
  // the final prose).
  | 'extract-character-persona-pass2'
  // Adventure Mode — playable adventures from finished books
  | 'adventure-extract-section-context' // PREP: per-section structured mining
  | 'adventure-extract-hooks'        // EXTRACT: book → 1-3 hooks, isPlayable bool
  | 'adventure-build-beats'          // BUILD pass 1: beats + win/fail-condition
  | 'adventure-build-cast'           // BUILD pass 2a: NPCs only
  | 'adventure-build-map'            // BUILD pass 2b: locations + npcPlacements
  | 'adventure-build-items'          // BUILD pass 3a: items[] only
  | 'adventure-build-interactables'  // BUILD pass 3b: hotspots WITHOUT dare (consumes items)
  | 'adventure-build-dares'          // BUILD pass 3b₂: DARE definitions referenced by interactableId (consumes Pass-A hotspots)
  | 'adventure-build-self'           // BUILD pass 3c: playerSelf only (consumes items + facts)
  | 'adventure-build-intro'          // BUILD pass 7: 3-block narrative onboarding (opening + playerStanza + situation)
  | 'adventure-play-turn';           // PLAY: per-turn narration + events

// =============================================================================
// Interfaces
// =============================================================================

/**
 * Execution parameters for a use case (backend only).
 * Used by domain exec config files.
 */
export interface UseCaseExecConfig {
  maxTokens: number;
  retries?: number;
  /** Tier to escalate to on parse-failure retries (resolved to a model at runtime). */
  retryTier?: SimpleTier;
}

/**
 * Model availability and selection config per use case.
 *
 * Tier-based (post 20260509 refactor): use cases speak only in `SimpleTier`
 * vocabulary. Concrete model names live in DB (`cfg_models.tier`) and are
 * resolved at runtime via `ModelConfigService.getDefaultModelForTier`.
 *
 * Overspend-warning is computed as
 *   `SIMPLE_TIER_ORDER[selected] > SIMPLE_TIER_ORDER[default]`
 * by `ModelSelectorSimple` (no `defaultTab`, no `favoriteModel`, no
 * `minTier` needed — `default` is the anchor and `available` is the
 * hard whitelist).
 */
export interface UseCaseModelConfig {
  /** Auto-selected tier + anchor for overspend warning. */
  default: SimpleTier;
  /** Optional whitelist. If omitted, all LLM tiers are allowed. */
  available?: SimpleTier[];
  defaultTemperature?: TemperaturePreset;
  defaultReasoningEffort?: ReasoningEffort;
  /** Human-readable use-case name (overspend dialog, model selector header). */
  displayName?: string;
}

// =============================================================================
// Constants
// =============================================================================

/** Default max tokens if not specified */
export const DEFAULT_MAX_TOKENS = 16384;

/**
 * All LLM tiers — used as default for `available` when a use case allows any tier.
 * Resolution to a concrete model name happens via DB lookup
 * (`ModelConfigService.getDefaultModelForTier`).
 */
const ALL_LLM_TIERS: SimpleTier[] = ['superBudget', 'allround', 'premium'];

// =============================================================================
// USE_CASE_MODEL_CONFIG — model availability + tier data (NO maxTokens/retries)
// =============================================================================

export const USE_CASE_MODEL_CONFIG: Record<UseCase, UseCaseModelConfig> = {
  // ===========================================================================
  // Book Creator - Planning & Ideation
  // ===========================================================================
  'generate-genre': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'generate-character': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-setting': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-plot': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-narrative': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-audience': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'generate-style': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-world-lore': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
    available: ['superBudget', 'premium'],
  },

  // ===========================================================================
  // WorldLore - Consistency & Extraction
  // ===========================================================================
  'validate-lore-consistency': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  'extract-lore-facts': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Section Creator - Writing Pipeline
  // ===========================================================================
  'generate-section': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-beats': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-drafts': {
    default: 'premium',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-critique': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'generate-rewrite': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-summary': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  'generate-title': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },
  'generate-compression': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  'generate-synonyms': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },

  // ===========================================================================
  // Whiteboard - Brainstorming & Extraction
  // ===========================================================================
  'whiteboard-chat': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
    displayName: 'Whiteboard',
  },
  'whiteboard-decomposition': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
    displayName: 'Whiteboard',
  },
  'whiteboard-wild-ideas': {
    default: 'superBudget',
    defaultTemperature: 'wild',
    defaultReasoningEffort: 'low',
    displayName: 'Whiteboard',
  },
  'whiteboard-extraction': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'whiteboard-blurb': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },
  'whiteboard-story-intelligence': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'whiteboard-story-preview': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },
  'generate-whiteboard-story-concept': {
    default: 'premium',
    defaultTemperature: 'wild',
    defaultReasoningEffort: 'none',
  },
  'generate-whiteboard-story-section': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'whiteboard-rename-entity': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },

  // ===========================================================================
  // Story Spark (Reimagined)
  // ===========================================================================
  'weave-spark-pitch': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
    displayName: 'Story Spark',
  },

  // ===========================================================================
  // Illustration - Character Extraction
  // ===========================================================================
  'illustration-extract-characters': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-translate-protagonist': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  'illustration-extract-section-moments': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-discover-section-moment': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-reassign-moment-location': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-generate-moment-prompt': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-generate-character-prompt': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-interpolate-prompts': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-describe-image': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  'illustration-analyze-moment-ref': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'illustration-compose-moment-ref-prompt': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },

  // ===========================================================================
  // Series Manager - Episode Planning
  // ===========================================================================
  'generate-series-ideas': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
    available: ['superBudget', 'premium'],
  },
  'generate-series-plot': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
    available: ['superBudget', 'premium'],
  },
  'generate-book-summary': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // SEO Metadata - Video Publishing
  // ===========================================================================
  'generate-book-seo-metadata': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'generate-book-seo-tiktok': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-book-seo-instagram': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-series-seo-metadata': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  /**
   * @deprecated Episode SEO is now handled by Book SEO with series context.
   * Kept for backwards compatibility. Use 'generate-book-seo-metadata' instead.
   */
  'generate-episode-seo-metadata': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Video - TTV Generation
  // ===========================================================================
  'video-generate-moment-prompt': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Thumbnail - YouTube Thumbnail Generation
  // ===========================================================================
  'generate-thumbnail-prompt': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  'suggest-thumbnail-title': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },
  'suggest-thumbnail-subtitle': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },
  'extract-thumbnail-context': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Translation - Multi-Language Export
  // ===========================================================================
  'translate-section': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'translate-book-title': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Agent - Autonomous Pipeline
  // ===========================================================================
  'agent-quality-gate': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'agent-vision-quality-gate': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'agent-video-director': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
    available: ['superBudget', 'premium'],
  },
  'agent-scene-mapper': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'agent-animation-director': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'agent-conversation-reflection': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Cover Generation - EPUB Publishing
  // ===========================================================================
  'generate-cover-concept': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'generate-cover-image': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Multi-Voice V2 — Dialog Parsing
  // Extracts turn-by-turn structure from section text with speaker attribution,
  // segment grouping (≤2 speakers), style preset suggestions, and audio tags.
  // ===========================================================================
  'parse-dialog': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    // 'low' suffices: the section-wide first-person/third-person decision is
    // carried by the restructured prompt (STEP 1 mode gate + whitespace-tolerant
    // offset matching), not by reasoning depth.
    defaultReasoningEffort: 'low',
  },
  'suggest-segment-style-variants': {
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Multi-Voice V2 — Book-Level Character Casting
  // Runs once per book. Reads character details (Whiteboard concept or linked
  // entities) and proposes a Gemini voice per character (+ aliases + reasoning).
  // Persists to cnt_books.voice_config.adhocSpeakers so per-section parsing has
  // a stable roster and voices stay consistent across sections.
  // ===========================================================================
  'cast-book-characters': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Multi-Voice V2 — Per-Character Voice Phrase Pre-Step
  // Runs once per book (lazy, cached). Distills a compact vocal-tonal noun
  // phrase per character ("kleine, neugierige Katze") from cnt_entities.data
  // (species/age/traits/role/...) and persists it to
  // cnt_entities.voice_config.voicePhrase[locale]. Consumed by parse-dialog
  // and expandSegmentStyle so per-segment style prompts stay character-anchored
  // instead of drifting between segments.
  // ===========================================================================
  'extract-character-voice-phrase': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Character — Persona Extraction
  // Runs at book-init time (whiteboardStoryPhase + Story-Spark pipeline).
  // Distills vocal-tonal Persona data (traits, speakingStyle) and a rich
  // Story-Domain `description` from concept/premise/sections in the book's
  // language. Writes into cnt_entities.data.persona.* and entity-root
  // description via upsertCharacterPersonaData. NEVER writes into
  // data.visual.* — that is the Visual-extract pipeline's domain.
  // ===========================================================================
  'extract-character-persona': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Character — Persona Refine Pass-2
  // Runs in the Export-Studio character-extraction pipeline AFTER Visual-
  // extract. Takes the unified-cast roster + Pass-1 persona and emits a
  // complete, refined persona set covering every cast member (incl.
  // characters the section writer invented post-concept). Output schema is
  // identical to Pass-1; persistence uses upsertCharacterPersonaData.
  // ===========================================================================
  'extract-character-persona-pass2': {
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },

  // ===========================================================================
  // Adventure Mode — playable adventures from finished books
  // ===========================================================================
  'adventure-extract-section-context': {
    // Flash-Lite mines each section in parallel for structured adventure
    // context (characters with verbatim voice samples, locations with
    // sensory anchors, items, dice-moment seeds, knowledge facts).
    // No reasoning needed — pure structured extraction.
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
  'adventure-extract-hooks': {
    // Flash-Lite extracts 1-3 hooks from finished book. Cheap, reasoning-light.
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-beats': {
    // Allround model designs the dramatic structure; reasoning helps avoid
    // logical gaps in the beat-chain.
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-cast': {
    // NPCs only — smaller cognitive load post-split from build-world. Allround
    // model for character consistency with the book.
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-map': {
    // Locations + connections + NPC placement Record. Reasoning helps verify
    // that every cast NPC ends up with exactly one placement entry — that
    // completeness contract was the original orphan-npc trap when the pass
    // was merged with cast design.
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-items': {
    // Pass 3a: only items[]. Smaller scope than legacy build-actions, same
    // tier — placement constraints (transitive reachability, NPC-name
    // collision) need consistent Flash-Preview behaviour.
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-interactables': {
    // Pass 3b₁ (post-2026-05-17 split): hotspots WITHOUT dare. Schema simpler
    // than before — DAREs moved to Pass 3b₂ (adventure-build-dares).
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-dares': {
    // Pass 3b₂ (post-2026-05-17 split): 3-4 DARE definitions with Class-C
    // minigame content (deduction / insult-duel / sequence-puzzle / etc.).
    // Small output (~5 dares), so a `medium` reasoning bump can be cheap if
    // post-roll-out shows persistent Class-C-content schema drift.
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-self': {
    // Pass 3c: only playerSelf. Voice + reflection — slightly more creative
    // latitude than the structural items/interactables passes.
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'low',
  },
  'adventure-build-intro': {
    // Pass 7: 3-block narrative onboarding (opening + playerStanza + situation).
    // Pure narrative output — `creative` temperature is appropriate (more
    // immersive prose than the structural passes need). Flash-Lite is
    // sufficient for ~200 words of structured prose. No reasoning needed —
    // pure narrative output (2026-06-01: low → none).
    default: 'superBudget',
    defaultTemperature: 'creative',
    defaultReasoningEffort: 'none',
  },
  'adventure-play-turn': {
    // Per-turn narration. Speed > depth. Flash-Lite is plenty for 1-3 sentence
    // narrations + small event list. Cuts cost-per-turn ~4×. No reasoning —
    // narration quality is temperature-driven, not reasoning-driven
    // (2026-06-01: low → none).
    default: 'superBudget',
    defaultTemperature: 'balanced',
    defaultReasoningEffort: 'none',
  },
};

// =============================================================================
// Helper Functions (tier-based — concrete model names are resolved from DB
// via ModelConfigService.getDefaultModelForTier)
// =============================================================================

/**
 * Get the default SimpleTier for a use case.
 * Concrete model name resolution is a separate (async) DB lookup —
 * see `ModelConfigService.getDefaultModelForTier(modelType, tier)`.
 */
export function getDefaultTierForUseCase(useCase: UseCase): SimpleTier {
  return USE_CASE_MODEL_CONFIG[useCase]?.default ?? 'allround';
}

/**
 * Get the list of allowed SimpleTiers for a use case.
 * Returns ALL_LLM_TIERS when the use case has no `available` whitelist
 * (the common case — most use cases allow all three tiers).
 */
export function getAvailableTiersForUseCase(useCase: UseCase): SimpleTier[] {
  return USE_CASE_MODEL_CONFIG[useCase]?.available ?? ALL_LLM_TIERS;
}

/**
 * Check whether a tier is selectable for a given use case.
 */
export function isTierAvailableForUseCase(tier: SimpleTier, useCase: UseCase): boolean {
  return getAvailableTiersForUseCase(useCase).includes(tier);
}

/**
 * Get default temperature preset for a use case.
 */
export function getDefaultTemperatureForUseCase(useCase: UseCase): TemperaturePreset {
  return USE_CASE_MODEL_CONFIG[useCase]?.defaultTemperature ?? 'balanced';
}

/**
 * Get default reasoning effort for a use case.
 */
export function getDefaultReasoningEffortForUseCase(useCase: UseCase): ReasoningEffort {
  return USE_CASE_MODEL_CONFIG[useCase]?.defaultReasoningEffort ?? 'low';
}
