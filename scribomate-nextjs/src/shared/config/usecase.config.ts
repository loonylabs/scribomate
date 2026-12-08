/**
 * Unified UseCase Configuration — Tier-based shim.
 *
 * Re-exports from model-availability.config.ts plus the per-use-case
 * EXEC_CONFIG (maxTokens, retries, retryTier). Legacy helpers
 * (`getDefaultModelForUseCase`, `getUseCaseTierConfig`, `SIMPLE_MODE_DEFAULTS`)
 * were removed in the 20260509 tier-and-display refactor — concrete model
 * names are now resolved at runtime via `ModelConfigService.getDefaultModelForTier`.
 *
 * IMPORTANT: This file must NOT import from domain exec config files
 * (usecase.config.illustration.ts, etc.). Those files are standalone so
 * that changing one domain does not cascade through this shim to all consumers.
 *
 * New code should import directly from:
 * - @/shared/config/model-availability.config  (frontend: tiers, temperature)
 * - @/shared/config/usecase.config.illustration (exec: maxTokens, retries)
 * - @/shared/config/usecase.config.book-creator (exec: maxTokens, retries)
 * - @/shared/config/usecase.config.section-wizard (exec: maxTokens, retries)
 */

// Re-export everything from model-availability
export type { UseCase, UseCaseModelConfig, UseCaseExecConfig } from './model-availability.config';
export {
  DEFAULT_MAX_TOKENS,
  USE_CASE_MODEL_CONFIG,
  getDefaultTierForUseCase,
  getAvailableTiersForUseCase,
  isTierAvailableForUseCase,
  getDefaultTemperatureForUseCase,
  getDefaultReasoningEffortForUseCase,
} from './model-availability.config';

import type { SimpleTier } from '@/shared/types/model-config.types';
import type { UseCase } from './model-availability.config';
import {
  USE_CASE_MODEL_CONFIG,
  DEFAULT_MAX_TOKENS,
} from './model-availability.config';

// =============================================================================
// Unified UseCaseConfig Interface (tier-based)
// =============================================================================

export interface UseCaseConfig {
  default: SimpleTier;
  available?: SimpleTier[];
  defaultTemperature?: import('@/shared/types/model-config.types').TemperaturePreset;
  defaultReasoningEffort?: import('@/shared/types/model-config.types').ReasoningEffort;
  displayName?: string;
  maxTokens: number;
  retries?: number;
  /** Tier to escalate to on parse-failure retries (resolved to a model at runtime). */
  retryTier?: SimpleTier;
}

// =============================================================================
// Exec config — all values inlined (NO imports from domain exec config files)
// This duplication is intentional: domain files are standalone for cascade isolation.
// =============================================================================

type ExecEntry = {
  maxTokens: number;
  retries?: number;
  /** Tier to escalate to on parse-failure retries (resolved to a model at runtime). */
  retryTier?: SimpleTier;
  /**
   * System-deterministic fixed temperature (0.0-2.0).
   * Takes precedence over the preset-based fallback in ScribomateBaseAIUseCase.execute().
   * Use ONLY for invariants that must not be configurable via presets
   * (e.g. deterministic rename/translation tasks). Never for user-facing creativity.
   */
  exactTemperature?: number;
};

const EXEC_CONFIG: Partial<Record<UseCase, ExecEntry>> = {
  // --- Book Creator ---
  'generate-genre':       { maxTokens: 16384 },
  'generate-character':   { maxTokens: 16384 },
  'generate-setting':     { maxTokens: 16384 },
  'generate-plot':        { maxTokens: 16384 },
  'generate-narrative':   { maxTokens: 16384 },
  'generate-audience':    { maxTokens: 16384 },
  'generate-style':       { maxTokens: 16384 },
  'generate-world-lore':  { maxTokens: 16384, retries: 2 },
  'generate-section':     { maxTokens: 16384 },
  'generate-title':       { maxTokens: 16384 },
  'generate-series-ideas':{ maxTokens: 16384 },
  'generate-series-plot': { maxTokens: 8192 },
  // --- Section Wizard ---
  'generate-beats':       { maxTokens: 16384, retries: 2 },
  'generate-drafts':      { maxTokens: 16384, retries: 2 },
  'generate-critique':    { maxTokens: 16384, retries: 2 },
  'generate-rewrite':     { maxTokens: 16384, retries: 2 },
  'generate-summary':     { maxTokens: 16384 },
  // --- Illustration ---
  'illustration-extract-characters':      { maxTokens: 10240, retries: 2, retryTier: 'premium' },
  'illustration-translate-protagonist':   { maxTokens: 2048 },
  'illustration-extract-section-moments': { maxTokens: 10240, retries: 2, retryTier: 'premium' },
  'illustration-discover-section-moment': { maxTokens: 4096, retries: 2, retryTier: 'premium' },
  'illustration-reassign-moment-location':{ maxTokens: 4096, retries: 1, retryTier: 'premium' },
  'illustration-generate-moment-prompt':  { maxTokens: 2048, retries: 2, retryTier: 'allround' },
  'illustration-generate-character-prompt':{ maxTokens: 2048 },
  'illustration-interpolate-prompts':     { maxTokens: 2048 },
  'illustration-describe-image':          { maxTokens: 1024 },
  'illustration-analyze-moment-ref':      { maxTokens: 2048 },
  'illustration-compose-moment-ref-prompt':{ maxTokens: 2048, retries: 2, retryTier: 'allround' },
  // --- WorldLore ---
  'validate-lore-consistency': { maxTokens: 4096 },
  'extract-lore-facts':        { maxTokens: 8192 },
  // --- Series ---
  'generate-book-summary': { maxTokens: 4096 },
  // --- SEO ---
  'generate-book-seo-metadata':    { maxTokens: 16384, retries: 2, retryTier: 'premium' },
  'generate-book-seo-tiktok':      { maxTokens: 2048,  retries: 1, retryTier: 'allround' },
  'generate-book-seo-instagram':   { maxTokens: 2048,  retries: 1, retryTier: 'allround' },
  'generate-series-seo-metadata':  { maxTokens: 4096, retries: 2, retryTier: 'allround' },
  'generate-episode-seo-metadata': { maxTokens: 4096, retries: 2, retryTier: 'allround' },
  // --- Video ---
  'video-generate-moment-prompt': { maxTokens: 4096, retries: 2, retryTier: 'allround' },
  // --- Thumbnail ---
  'generate-thumbnail-prompt':    { maxTokens: 4096 },
  'suggest-thumbnail-title':      { maxTokens: 1024, retries: 1, retryTier: 'allround' },
  'suggest-thumbnail-subtitle':   { maxTokens: 1024, retries: 1, retryTier: 'allround' },
  'extract-thumbnail-context':    { maxTokens: 512, retries: 1 },
  // --- Translation ---
  'translate-book-title': { maxTokens: 256 },
  'translate-section':    { maxTokens: 16384 },
  // --- Agent ---
  'agent-quality-gate':            { maxTokens: 4096 },
  'agent-vision-quality-gate':     { maxTokens: 4096 },
  'agent-video-director':          { maxTokens: 16384 },
  'agent-scene-mapper':            { maxTokens: 16384 },
  'agent-animation-director':      { maxTokens: 8192 },
  'agent-conversation-reflection': { maxTokens: 4096 },
  // --- Cover ---
  'generate-cover-concept': { maxTokens: 4096, retries: 2, retryTier: 'allround' },
  'generate-cover-image':   { maxTokens: 1000 },
  // --- Story Spark (Reimagined) ---
  // 1-sentence pitch woven from 3 cards or a tonight-pitch personalisation.
  // flash-lite + reasoning=none keeps it sub-second; the Whiteboard pipeline
  // takes over from there.
  'weave-spark-pitch': { maxTokens: 512, retries: 1 },
  // --- Whiteboard ---
  'generate-whiteboard-story-concept':  { maxTokens: 16000 },
  'generate-whiteboard-story-section':  { maxTokens: 16000 },
  'whiteboard-story-intelligence':      { maxTokens: 8192 },
  'whiteboard-rename-entity':           { maxTokens: 32000, retries: 1, exactTemperature: 0.2 },
  'whiteboard-chat':                    { maxTokens: 16384 },
  'whiteboard-decomposition':           { maxTokens: 16384 },
  'whiteboard-extraction':              { maxTokens: 16384 },
  'whiteboard-blurb':                   { maxTokens: 16384 },
  'whiteboard-story-preview':           { maxTokens: 16384 },
  'whiteboard-wild-ideas':              { maxTokens: 16384 },
  // --- Synonyms / Compression ---
  'generate-synonyms':                  { maxTokens: 2048 },
  'generate-compression':               { maxTokens: 16384 },
  // --- Multi-Voice V2 — Dialog Parser + Style Variants + Character Casting ---
  'parse-dialog':                       { maxTokens: 16384, retries: 1 },
  'suggest-segment-style-variants':     { maxTokens: 4096, retries: 1 },
  'cast-book-characters':               { maxTokens: 4096, retries: 1 },
  'extract-character-voice-phrase':     { maxTokens: 2048, retries: 1 },
  // --- Character Schema-Split — Persona Extraction at Book-Init ---
  'extract-character-persona':          { maxTokens: 16384, retries: 1 },
  // --- Character Schema-Split — Persona Refine Pass-2 (Export-Studio) ---
  'extract-character-persona-pass2':    { maxTokens: 16384, retries: 1 },
  // --- Adventure Mode ---
  // maxTokens=8192 (was 4096): Flash-Lite + thinking=low can burn the
  // initial 4k entirely on reasoning, returning finishReason=MAX_TOKENS
  // with zero content (observed on a real section-context extraction).
  // 8k gives reasoning + structured output headroom.
  'adventure-extract-section-context':  { maxTokens: 8192, retries: 2 },
  'adventure-extract-hooks':            { maxTokens: 32768, retries: 1 },
  'adventure-build-beats':              { maxTokens: 32768, retries: 1 },
  // Cast + map ceilings sized for standard builds (60-action budget): 5+ NPCs
  // and 8+ locations, both with full locale-record names + descriptions +
  // dialogue hints. 24k gives headroom for reasoning + structured output and
  // remains defensive against reasoning-token spikes.
  'adventure-build-cast':               { maxTokens: 24576, retries: 1 },
  'adventure-build-map':                { maxTokens: 24576, retries: 1 },
  // Actions budget sized for standard builds: minChainHotspots=18 chain-tier
  // interactables plus flavor/easter-egg hotspots, each with locale-record
  // look-text + defaultGateMessage + (for chain) useCombinations and
  // dare-branches.
  // Split of legacy build-actions (49k) into 3 passes. Sum stays 49152 so
  // credit reservation is identical. interactables gets the lion's share
  // (~67%) because it owns most of the hotspot data ×
  // locale-record look + defaultGateMessage + useCombinations + dare.
  // items + self need ~16% each (5-15 items + 1 playerSelf block).
  'adventure-build-items':              { maxTokens: 8192, retries: 1 },
  // 2026-05-17 split: DAREs moved from build-interactables to build-dares.
  // Pass-A schema is slimmer now — 24576 covers 25-35 hotspots × locale-record
  // look + defaultGateMessage + useCombinations. Pass-B owns the Class-C
  // budget (8192 covers 3-5 dares with rich content).
  'adventure-build-interactables':      { maxTokens: 24576, retries: 1 },
  'adventure-build-dares':              { maxTokens: 8192, retries: 1 },
  'adventure-build-self':               { maxTokens: 8192, retries: 1 },
  // Pass 7: 3-block intro (opening + playerStanza + situation), ~200 words
  // structured JSON output. 4096 covers narrative content (~700 tokens) plus
  // Flash-Lite reasoning + structured-output headroom.
  'adventure-build-intro':              { maxTokens: 4096, retries: 1 },
  'adventure-play-turn':                { maxTokens: 8192, retries: 1 },
};

// =============================================================================
// USE_CASE_CONFIG — merged model + exec config (backwards compatibility)
// =============================================================================

function buildUseCaseConfig(): Record<UseCase, UseCaseConfig> {
  const result = {} as Record<UseCase, UseCaseConfig>;
  for (const [key, modelCfg] of Object.entries(USE_CASE_MODEL_CONFIG) as [UseCase, typeof USE_CASE_MODEL_CONFIG[UseCase]][]) {
    const execCfg: ExecEntry = EXEC_CONFIG[key] ?? { maxTokens: DEFAULT_MAX_TOKENS };
    result[key] = {
      ...modelCfg,
      maxTokens: execCfg.maxTokens,
      ...(execCfg.retries !== undefined && { retries: execCfg.retries }),
      ...(execCfg.retryTier !== undefined && { retryTier: execCfg.retryTier }),
    };
  }
  return result;
}

export const USE_CASE_CONFIG: Record<UseCase, UseCaseConfig> = buildUseCaseConfig();

// =============================================================================
// Legacy Helper Functions (still exported for backwards compatibility)
// =============================================================================

/**
 * Get the full configuration for a use case.
 */
export function getUseCaseConfig(useCase: UseCase): UseCaseConfig {
  return USE_CASE_CONFIG[useCase];
}

/**
 * Get max tokens for a use case.
 */
export function getMaxTokensForUseCase(useCase: UseCase): number {
  return USE_CASE_CONFIG[useCase]?.maxTokens ?? DEFAULT_MAX_TOKENS;
}

/**
 * Get retry count for a use case.
 * Returns 0 if not configured (no retry = existing fallback behavior).
 */
export function getRetriesForUseCase(useCase: UseCase): number {
  return USE_CASE_CONFIG[useCase]?.retries ?? 0;
}

/**
 * Get the retry escalation tier for a use case.
 * Returns undefined if not configured (retries use the same model as the original request).
 * The tier is resolved to a concrete model at runtime via ModelConfigService.
 */
export function getRetryTierForUseCase(useCase: UseCase): SimpleTier | undefined {
  return USE_CASE_CONFIG[useCase]?.retryTier;
}

/**
 * Get the system-deterministic fixed temperature for a use case, if configured.
 * Read directly from EXEC_CONFIG — not merged into USE_CASE_CONFIG because
 * this is a narrow invariant signal for the base class, not user-facing config.
 */
export function getExactTemperatureForUseCase(useCase: UseCase): number | undefined {
  return EXEC_CONFIG[useCase]?.exactTemperature;
}
