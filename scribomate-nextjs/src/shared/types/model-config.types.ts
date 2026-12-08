/**
 * Model Configuration Types
 * Shared types for cfg_models table and related APIs
 */

// =============================================================================
// Model Types
// =============================================================================

/**
 * Supported model types
 */
export type ModelType = 'llm' | 'tts' | 't2image' | 'ttv' | 'stt' | 'embedding' | 'i2image';

/**
 * Required role for model visibility
 * Hierarchy: 'user' < 'moderator' < 'admin'
 * A model is visible if user role >= required_role
 */
export type ModelRequiredRole = 'user' | 'moderator' | 'admin';

/**
 * Supported providers (LLM + future multi-modal)
 */
export type ModelProvider =
  // LLM-focused providers
  | 'anthropic'
  | 'google'
  | 'openai'
  | 'ollama'
  | 'requesty'
  | 'inceptron'
  // Cloud platforms (multi-modal)
  | 'azure'
  | 'bedrock'
  | 'vertex'
  // TTS/audio providers
  | 'elevenlabs'
  | 'gemini'
  // Future providers
  | 'playht'
  | 'stability'
  | 'midjourney'
  | 'replicate';

// =============================================================================
// Capabilities (Type-specific technical features)
// =============================================================================

/**
 * Temperature presets structure from DB (capabilities.temperature.presets)
 * Defines the 3-step creativity slider values
 */
export interface TemperaturePresetsConfig {
  balanced: number;  // Default: 0.7 - Consistent, focused output
  creative: number;  // Default: 1.0 - More varied output
  wild: number;      // Default: 1.3 - Maximum creativity
}

/**
 * Temperature configuration for LLMs
 * Loaded from DB capabilities.temperature
 */
export interface TemperatureConfig {
  default: number;
  min: number;
  max: number;
  /** Presets from DB - if not present, use DEFAULT_TEMPERATURE_PRESETS_CONFIG */
  presets?: TemperaturePresetsConfig;
}

/**
 * Pricing configuration for LLMs (per million tokens)
 */
export interface LLMPricing {
  inputPerMillion: number;
  outputPerMillion: number;
}

/**
 * Pricing configuration for TTS (per character or per minute)
 */
export interface TTSPricing {
  perCharacter?: number;
  perMinute?: number;
}

/**
 * Pricing configuration for T2Image (per image)
 */
export interface T2ImagePricing {
  perImage: number;
  /**
   * Surcharge per reference image (USD). Only set for models with
   * megapixel + reference pricing (FLUX.2 [pro]: $0.015/ref). Absent for
   * flat-priced models, where the per-image price already covers references.
   */
  perReferenceImage?: number;
}

/**
 * LLM-specific capabilities
 */
export interface LLMCapabilities {
  temperature: TemperatureConfig;
  streaming?: boolean;
  tools?: boolean;
  vision?: boolean;
  extendedThinking?: boolean;
  maxOutputTokens?: number;
  contextWindow?: number;
  /** Region rotation config for 429 quota errors (Vertex AI). Read at init time. */
  regionRotation?: RegionRotationConfigDB;
  pricing: LLMPricing;
}

/**
 * TTS Voice configuration
 */
export interface TTSVoice {
  id: string;
  name: string;
  gender: 'male' | 'female' | 'neutral';
  language?: string;  // Voice language (e.g., 'de-DE', 'en-US')
  adjective?: string;
  adjectiveEn?: string;
}

/**
 * TTS-specific capabilities
 */
export interface TTSCapabilities {
  voices: TTSVoice[];
  languages: string[];
  formats: string[];
  maxCharacters?: number;
  defaultVoice?: string;
  edenaiProvider?: string;
  pricing: TTSPricing;
}

/**
 * Region rotation config stored in cfg_models capabilities JSONB.
 * Mirrors @loonylabs/tti-middleware RegionRotationConfig structure.
 * Used by ttiService to configure per-model region rotation on 429 errors.
 */
export interface RegionRotationConfigDB {
  regions: string[];
  fallback: string;
  alwaysTryFallback?: boolean;
}

/**
 * T2Image-specific capabilities
 */
export interface T2ImageCapabilities {
  resolutions: string[];
  styles: string[];
  aspectRatios: string[];
  maxPromptLength?: number;
  /** Middleware model ID for TTI service (e.g., 'gemini-flash-image', 'gemini-pro-image') */
  middlewareModelId?: string;
  /** Region rotation config for 429 quota errors. Read by ttiService at init time. */
  regionRotation?: RegionRotationConfigDB;
  pricing: T2ImagePricing;
  /** Whether this model supports mask-based image editing (inpainting). Only models with this flag may be shown in the masking variant selector. */
  imageEditing?: boolean;
}

/**
 * Union type for all capabilities
 */
export type ModelCapabilities = LLMCapabilities | TTSCapabilities | T2ImageCapabilities | Record<string, unknown>;

// =============================================================================
// Display (UI/Presentation — replaces legacy `properties` JSONB)
// =============================================================================

/**
 * Badge types for model display
 */
export type BadgeType =
  // Style badges
  | 'verbose'
  | 'concise'
  | 'creative'
  | 'analytical'
  | 'fast'
  | 'balanced'
  // Cost/tier badges
  | 'super-budget'
  | 'budget'
  | 'allround'
  | 'premium';

/**
 * Simple mode configuration for beginners
 */
export interface SimpleModeConfig {
  order: number;
}

/**
 * Model display payload stored in cfg_models.display (JSONB).
 * All UI/Naming concerns live here; technical capabilities stay in `capabilities`.
 *
 * Lookup order for the selector button text:
 *   shortName ?? displayName ?? modelFamily ?? model_name
 */
export interface ModelDisplay {
  /** Ultra-short label for selector buttons (LLM only). E.g. "Flash Lite", "Flash", "Pro" */
  shortName?: string;
  /** Detailed name for selector cards (TTS/TTI). E.g. "Gemini Fairy Tale", "ElevenLabs TTS (EdenAI)" */
  displayName?: string;
  /** Generation family. E.g. "gemini-3.1-flash-lite". Used for grouping in admin views. */
  modelFamily?: string;
  /** Long-form description (admin / fallback). */
  description?: string;
  /** Localized short descriptions for selector cards. Key = locale (e.g. 'en', 'de'). */
  descriptions?: Record<string, string>;
  /** UI badges (e.g. "fast", "budget"). */
  badges?: BadgeType[];
  /** Legacy simple-mode ordering hint (LLM). */
  simpleMode?: SimpleModeConfig;
  /** Hide from selector UIs (legacy soft-deactivation marker — use top-level `active` instead for new code). */
  inactive?: boolean;
  /** TTS only: model exclusively for multi-speaker dialog synthesis (Gemini 3.1 Flash TTS Dialog API), hide from single-voice TTSVoiceSelector. */
  dialogOnly?: boolean;
  /** TTI only: which use case this model serves (e.g. 'character', 'section'). */
  useCase?: string;
  /** TTS only (Gemini Dialog): action label. */
  actionName?: string;
}

/**
 * @deprecated Renamed to {@link ModelDisplay} as part of the
 * 20260509 cfg_models tier-and-display refactor. Old `properties` JSONB
 * column has been replaced by the new `display` JSONB column with the
 * same shape. Will be removed once all callers migrate.
 */
export type ModelProperties = ModelDisplay;

// =============================================================================
// Tier System (replaces both `SIMPLE_MODE_DEFAULTS` and the obsolete
// quality-based `ModelTier` ('low'|'medium'|'high'). One tier world,
// type-specific values.)
// =============================================================================

/** LLM tiers: matches cfg_models.tier CHECK for model_type='llm'. */
export type SimpleTier = 'superBudget' | 'allround' | 'premium';

/** TTS tiers: matches cfg_models.tier CHECK for model_type='tts'. */
export type TTSTier = 'budget' | 'standard' | 'high' | 'premium';

/** TTI tiers: matches cfg_models.tier CHECK for model_type='t2image'. */
export type TTITier = 'standard' | 'enhanced';

/** Any tier value across model types. */
export type ModelTier = SimpleTier | TTSTier | TTITier;

/**
 * Numeric ordering for SimpleTier — used by the overspend-warning logic
 * in the model selector. A user choosing a higher-tier model than the
 * use case's default tier triggers a confirmation dialog.
 */
export const SIMPLE_TIER_ORDER: Record<SimpleTier, number> = {
  superBudget: 0,
  allround: 1,
  premium: 2,
};

/** Numeric ordering for TTITier (overspend-warning for image generation). */
export const TTI_TIER_ORDER: Record<TTITier, number> = {
  standard: 0,
  enhanced: 1,
};

// =============================================================================
// Database Entity
// =============================================================================

/**
 * Raw database row from cfg_models.
 *
 * Schema (post 20260509 tier-refactor):
 *   - tier (TEXT, nullable): SimpleTier|TTSTier|TTITier — type-specific vocabulary
 *   - display (JSONB): all UI/Naming (replaces legacy `properties` + top-level
 *     `description` + top-level `model_family`)
 *   - capabilities (JSONB): technical features (incl. `reasoning` post-refactor)
 */
export interface ModelConfigRow {
  id: number;
  model_name: string;
  provider: ModelProvider;
  model_type: ModelType;
  quality_score: number | null;
  speed_score: number | null;
  cost_score: number | null;
  // NO cost columns - pricing is in capabilities.pricing
  active: boolean;
  /** SimpleTier | TTSTier | TTITier — value range constrained per model_type by DB CHECK. */
  tier: ModelTier | null;
  /** Minimum role required to see/use this model. Default: 'user' (all authenticated) */
  required_role: ModelRequiredRole;
  capabilities: ModelCapabilities;
  display: ModelDisplay;
  created_at: string;
  updated_at: string;
}

// =============================================================================
// API Response Types
// =============================================================================

/**
 * Model info for frontend consumption.
 * Returned by /api/models. Frontend selectors render based on `display`.
 */
export interface ModelInfo {
  modelName: string;
  provider: ModelProvider;
  modelType: ModelType;
  qualityScore?: number;
  speedScore?: number;
  costScore?: number;
  active: boolean;
  /** SimpleTier|TTSTier|TTITier — type-specific. May be null for ttv or unmapped rows. */
  tier?: ModelTier | null;
  /** Whether the model is selectable for the current use case (after `available` filter). */
  isAvailable?: boolean;
  /** Minimum role required to see/use this model. Default: 'user' */
  requiredRole?: ModelRequiredRole;
  // Capabilities (type-specific, includes pricing)
  capabilities: ModelCapabilities;
  // Display payload (UI/Naming)
  display: ModelDisplay;
  // Convenience accessors for LLMs (extracted from capabilities)
  temperatureConfig?: TemperatureConfig;
  pricing?: LLMPricing; // Convenience accessor from capabilities.pricing
}

// =============================================================================
// Temperature Presets
// =============================================================================

/**
 * Temperature preset levels for UI slider
 * 3 levels: balanced (0.7) → creative (1.0) → wild (1.3)
 */
export type TemperaturePreset = 'balanced' | 'creative' | 'wild';

// =============================================================================
// Reasoning Effort (Thinking Strength)
// =============================================================================

/**
 * Reasoning effort levels for AI thinking/reasoning control
 * Maps to provider-specific implementations:
 * - Google Gemini 2.5: thinkingBudget (0, 1024, 8192)
 * - Google Gemini 3.x: thinkingLevel (MINIMAL, LOW, MEDIUM)
 * - Anthropic: budget_tokens for Extended Thinking
 *
 * Note: 'high' was removed (2026-05-29) — the selector + all use cases cap at
 * 'medium'. The middleware type still accepts 'high'; Scribomate just never emits it.
 */
export type ReasoningEffort = 'none' | 'low' | 'medium';

/**
 * Reasoning effort preset UI configuration
 */
export interface ReasoningEffortPresetConfig {
  label: string;
  labelDe: string;
  description: string;
  descriptionDe: string;
}

/**
 * Reasoning effort presets for UI
 */
export const REASONING_EFFORT_PRESETS: Record<ReasoningEffort, ReasoningEffortPresetConfig> = {
  none: {
    label: 'Off',
    labelDe: 'Aus',
    description: 'No extended thinking',
    descriptionDe: 'Kein erweitertes Denken',
  },
  low: {
    label: 'Light',
    labelDe: 'Leicht',
    description: 'Quick analysis',
    descriptionDe: 'Schnelle Analyse',
  },
  medium: {
    label: 'Medium',
    labelDe: 'Mittel',
    description: 'Balanced thinking',
    descriptionDe: 'Ausgewogenes Denken',
  },
};

/**
 * Ordered array of reasoning effort presets for slider (3 steps)
 */
export const REASONING_EFFORT_ORDER: ReasoningEffort[] = ['none', 'low', 'medium'];

/**
 * Get reasoning effort preset from index (0-2). Clamps to the valid range.
 */
export function getReasoningEffortFromIndex(index: number): ReasoningEffort {
  return REASONING_EFFORT_ORDER[Math.max(0, Math.min(2, index))] || 'medium';
}

/**
 * Get index for reasoning effort (0-2). Unknown/legacy values (e.g. a stored
 * 'high') fall back to medium (index 2).
 */
export function getReasoningEffortIndex(effort: ReasoningEffort): number {
  const index = REASONING_EFFORT_ORDER.indexOf(effort);
  return index >= 0 ? index : 2; // Default to medium (index 2)
}

/**
 * Default reasoning effort
 */
export const DEFAULT_REASONING_EFFORT: ReasoningEffort = 'medium';

/**
 * Temperature preset UI configuration (labels + fallback values)
 *
 * NOTE: The actual temperature VALUES should come from DB capabilities.temperature.presets
 * These fallback values (0.7, 1.0, 1.3) are used when DB config is not available.
 * The labels are always used from here for i18n.
 *
 * @see DEFAULT_TEMPERATURE_PRESETS_CONFIG for the fallback values
 * @see 011_temperature_presets.sql for DB migration
 */
export const TEMPERATURE_PRESETS: Record<TemperaturePreset, { value: number; label: string; labelDe: string }> = {
  balanced: {
    value: 0.7,
    label: 'Balanced',
    labelDe: 'Ausgewogen',
  },
  creative: {
    value: 1.0,
    label: 'Creative',
    labelDe: 'Kreativ',
  },
  wild: {
    value: 1.3,
    label: 'Wild',
    labelDe: 'Wild',
  },
};

/**
 * Ordered array of presets for slider
 */
export const TEMPERATURE_PRESET_ORDER: TemperaturePreset[] = ['balanced', 'creative', 'wild'];

/**
 * Get temperature preset from value (snap to nearest)
 */
export function getTemperaturePreset(value: number): TemperaturePreset {
  if (value <= 0.85) return 'balanced';
  if (value <= 1.15) return 'creative';
  return 'wild';
}

/**
 * Get preset index for slider (0, 1, 2)
 */
export function getTemperaturePresetIndex(value: number): number {
  const preset = getTemperaturePreset(value);
  return TEMPERATURE_PRESET_ORDER.indexOf(preset);
}

/**
 * Default temperature presets (fallback if DB presets not available)
 * These values should match the DB migration (011_temperature_presets.sql)
 */
export const DEFAULT_TEMPERATURE_PRESETS_CONFIG: TemperaturePresetsConfig = {
  balanced: 0.7,
  creative: 1.0,
  wild: 1.3,
};

/**
 * Default temperature config if not specified in capabilities
 * Includes presets for the 3-step creativity slider
 */
export const DEFAULT_TEMPERATURE_CONFIG: TemperatureConfig = {
  default: 0.7,
  min: 0.0,
  max: 2.0,
  presets: DEFAULT_TEMPERATURE_PRESETS_CONFIG,
};
