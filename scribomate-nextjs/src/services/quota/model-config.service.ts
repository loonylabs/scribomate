/**
 * Model Configuration Service
 * Loads and caches model costs from database
 *
 * Ported from Express backend with minimal changes:
 * - Import paths adjusted for Next.js (@/ alias)
 * - SupabaseClient type imported from @supabase/supabase-js
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logging';

import {
  ModelType,
  ModelProvider,
  ModelCapabilities,
  ModelDisplay,
  ModelTier,
  LLMCapabilities,
  LLMPricing,
  TTSCapabilities,
  TTSPricing,
  TemperaturePreset,
  DEFAULT_TEMPERATURE_PRESETS_CONFIG,
} from '@/shared/types/model-config.types';

/**
 * Model cost configuration from database (post 20260509 schema refactor).
 * Replaces legacy `model_family`, `description`, `properties` with the
 * `display` JSONB and the new top-level `tier` column.
 *
 * Pricing lives in `capabilities.pricing` (LLM) or `capabilities.pricing.perCharacter|perMinute` (TTS).
 */
export interface ModelCost {
  id: number;
  modelName: string;
  provider: ModelProvider;
  modelType: ModelType;
  /** SimpleTier|TTSTier|TTITier — type-specific. Null for ttv or unmapped rows. */
  tier: ModelTier | null;
  // Pricing extracted from capabilities.pricing for LLMs
  costPerMillionInputTokens: number;
  costPerMillionOutputTokens: number;
  active: boolean;
  capabilities: ModelCapabilities;
  display: ModelDisplay;
  // Direct access to pricing object
  pricing?: LLMPricing;
  createdAt: string;
  updatedAt: string;
}

/**
 * Cached model cost with expiration
 */
interface CachedModelCosts {
  models: Map<string, ModelCost>;
  loadedAt: number;
  ttlMs: number;
}

/**
 * ModelConfigService
 * Loads and caches model costs from database
 *
 * Usage:
 * ```typescript
 * const service = new ModelConfigService(supabaseClient);
 * const cost = await service.getModelCost('claude-sonnet-4-5-20250902');
 * // Returns: { costPerMillionInputTokens: 3.00, costPerMillionOutputTokens: 15.00 }
 * ```
 */
export class ModelConfigService {
  private cache: CachedModelCosts | null = null;
  private readonly cacheTtlMs = 3600000; // 1 hour cache
  private isLoading = false;

  constructor(private supabase: SupabaseClient) {
    this.validateConnection();
  }

  /**
   * Validates Supabase connection
   */
  private validateConnection(): void {
    if (!this.supabase) {
      throw new Error('Supabase client not provided to ModelConfigService');
    }
    logger.info('ModelConfigService initialized', {
      context: 'ModelConfigService'
    });
  }

  /**
   * Load all active models from database
   */
  private async loadModelsFromDatabase(): Promise<Map<string, ModelCost>> {
    try {
      logger.info('Loading model costs from database', {
        context: 'ModelConfigService'
      });

      // EGRESS OPTIMIZATION: Select only needed columns instead of *
      const MODEL_COLUMNS = `
        id, model_name, provider, model_type, tier,
        active, capabilities, display, created_at, updated_at
      `;

      const { data, error } = await this.supabase
        .from('cfg_models')
        .select(MODEL_COLUMNS)
        .eq('active', true)
        .order('provider', { ascending: true });

      if (error) {
        throw new Error(`Database query failed: ${error.message}`);
      }

      if (!data || data.length === 0) {
        logger.warn('No active models found in database', {
          context: 'ModelConfigService'
        });
        return new Map();
      }

      // Convert to Map with camelCase keys
      const models = new Map<string, ModelCost>();

      data.forEach((row: Record<string, unknown>) => {
        const capabilities = (row.capabilities as ModelCapabilities) || {};
        const modelType = (row.model_type as ModelType) || 'llm';

        // Extract pricing from capabilities.pricing for LLMs
        let costPerMillionInputTokens = 0;
        let costPerMillionOutputTokens = 0;
        let pricing: LLMPricing | undefined;

        if (modelType === 'llm') {
          const llmCaps = capabilities as LLMCapabilities;
          if (llmCaps.pricing) {
            pricing = llmCaps.pricing;
            costPerMillionInputTokens = llmCaps.pricing.inputPerMillion || 0;
            costPerMillionOutputTokens = llmCaps.pricing.outputPerMillion || 0;
          }
        }

        const model: ModelCost = {
          id: row.id as number,
          modelName: row.model_name as string,
          provider: row.provider as ModelCost['provider'],
          modelType,
          tier: (row.tier as ModelTier | null) ?? null,
          costPerMillionInputTokens,
          costPerMillionOutputTokens,
          active: row.active as boolean,
          capabilities,
          display: (row.display as ModelDisplay) || {},
          pricing,
          createdAt: row.created_at as string,
          updatedAt: row.updated_at as string
        };
        models.set(row.model_name as string, model);
      });

      logger.info('Successfully loaded model costs', {
        context: 'ModelConfigService',
        metadata: {
          totalModels: models.size,
          providers: Array.from(new Set(data.map((m: Record<string, unknown>) => m.provider)))
        }
      });

      return models;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load model costs from database', {
        context: 'ModelConfigService',
        metadata: { error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Check if cache is still valid
   */
  private isCacheValid(): boolean {
    if (!this.cache) return false;
    const ageMs = Date.now() - this.cache.loadedAt;
    return ageMs < this.cache.ttlMs;
  }

  /**
   * Get or load models from cache/database
   */
  private async getOrLoadModels(): Promise<Map<string, ModelCost>> {
    // Return cached data if valid
    if (this.isCacheValid() && this.cache) {
      return this.cache.models;
    }

    // Wait if another load is in progress
    if (this.isLoading) {
      const startTime = Date.now();
      while (this.isLoading && Date.now() - startTime < 5000) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (this.cache) return this.cache.models;
    }

    // Load from database
    this.isLoading = true;
    try {
      const models = await this.loadModelsFromDatabase();
      this.cache = {
        models,
        loadedAt: Date.now(),
        ttlMs: this.cacheTtlMs
      };
      return models;
    } finally {
      this.isLoading = false;
    }
  }

  /**
   * Get cost for a specific model
   * Throws error if model not found
   */
  async getModelCost(modelName: string): Promise<ModelCost> {
    const models = await this.getOrLoadModels();

    const model = models.get(modelName);
    if (!model) {
      logger.warn('Model not found in configuration', {
        context: 'ModelConfigService',
        metadata: { modelName }
      });
      throw new Error(`Model '${modelName}' not found in cfg_models table`);
    }

    return model;
  }

  /**
   * Get cost for a model family (returns the first/latest version found)
   * Useful for when you only have the family name (e.g., "claude-sonnet-4-5")
   * without the version timestamp (e.g., "claude-sonnet-4-5-20250902")
   */
  async getModelCostByFamily(modelFamily: string): Promise<ModelCost> {
    const models = await this.getOrLoadModels();

    // Find first model matching this family (display.modelFamily post-refactor)
    for (const model of models.values()) {
      if (model.display.modelFamily === modelFamily) {
        return model;
      }
    }

    logger.warn('Model family not found in configuration', {
      context: 'ModelConfigService',
      metadata: { modelFamily }
    });
    throw new Error(`Model family '${modelFamily}' not found in cfg_models table`);
  }

  /**
   * Resolve the active model name for a (modelType, tier) pair.
   * Returns null if no active model holds that tier slot.
   *
   * The DB UNIQUE INDEX cfg_models_tier_active_uniq guarantees that at most
   * one active row exists per (model_type, tier). This is the primary
   * lookup point that replaces the legacy SIMPLE_MODE_DEFAULTS code constant.
   *
   * @example
   * ```typescript
   * const modelName = await service.getDefaultModelForTier('llm', 'superBudget');
   * // → 'gemini-3.1-flash-lite-preview' (or 'gemini-3.1-flash-lite' post-GA)
   * ```
   */
  async getDefaultModelForTier(modelType: ModelType, tier: ModelTier): Promise<string | null> {
    // ── TWO-TIER LLM MIX — 'allround' is served by 'superBudget' ─────────────────
    // Product decision 2026-10-15: users get two LLM tiers, superBudget and
    // premium. Every 'allround' request is served from 'superBudget' (Vertex
    // flash-lite). This covers ALL resolution paths (use-case default, forced
    // tierOverride, retryTier, simple-mode UI selection). No use case defaults to
    // 'allround'; it remains as the fallback for use cases without a config entry.
    //
    // History: since the EU model mix (2026-05-29) the 'allround' row is Kimi K2.5
    // on AWS Bedrock (eu-north-1). The remap kept all user traffic away from
    // Bedrock and became the intended design with the two-tier decision. The
    // Bedrock row stays in cfg_models; DO NOT remove it from the DB (usage joins).
    //
    // Reopening a real middle tier is NOT just deleting this block. Three things
    // have to line up, or the tier breaks in a different way:
    //   1. BEDROCK_API_KEY must be set in the deployment environment. Bedrock
    //      authenticates through that bearer token alone (no SigV4, no AWS SDK), so
    //      every allround call would fail on a missing key instead of being quietly
    //      remapped.
    //   2. cfg_models.required_role for moonshotai.kimi-k2.5 must go back to 'user'.
    //      It is 'admin' as a second lock, so this comment block is not the only
    //      thing keeping traffic away from AWS.
    //   3. Bedrock needs a data-processing agreement covering this use before it
    //      receives user content (a legal requirement; never put in place here).
    //
    // Why a middle tier was not filled on 2026-10-15: within Google's Flash line the
    // newest model (3.8 Flash) is also cheaper than the one before it (3.5 Flash), so
    // there is no meaningful step between flash-lite and premium. A Vertex model for
    // 'allround' would also make the Bedrock points above moot.
    let effectiveTier = tier;
    if (tier === 'allround') {
      // debug, not warn: since the two-tier decision this is the intended path.
      logger.debug('allround tier served by superBudget (two-tier LLM mix)', {
        context: 'ModelConfigService.getDefaultModelForTier',
        metadata: { modelType, requestedTier: tier },
      });
      effectiveTier = 'superBudget';
    }
    // ─────────────────────────────────────────────────────────────────────────────
    const models = await this.getOrLoadModels();
    for (const model of models.values()) {
      if (model.modelType === modelType && model.tier === effectiveTier && model.active) {
        return model.modelName;
      }
    }
    return null;
  }

  /**
   * Lookup the display payload for a model. Returns an empty object if the
   * model is not in the cache (e.g. for historical job records referencing
   * a deactivated model).
   */
  async getModelDisplay(modelName: string): Promise<ModelDisplay> {
    const models = await this.getOrLoadModels();
    return models.get(modelName)?.display ?? {};
  }

  /**
   * Get all active models
   */
  async getAllModels(): Promise<ModelCost[]> {
    const models = await this.getOrLoadModels();
    return Array.from(models.values());
  }

  /**
   * Get models by provider
   */
  async getModelsByProvider(provider: string): Promise<ModelCost[]> {
    const models = await this.getOrLoadModels();
    return Array.from(models.values())
      .filter(m => m.provider === provider);
  }

  /**
   * Check if model exists and is active
   */
  async modelExists(modelName: string): Promise<boolean> {
    try {
      const models = await this.getOrLoadModels();
      return models.has(modelName);
    } catch {
      return false;
    }
  }

  /**
   * Check if a model supports reasoning (extended thinking).
   * Reads from capabilities.reasoning (technical capability, not UI).
   *
   * @param modelName - Model name (e.g., 'gemini-3.1-pro-preview')
   * @returns true if model supports reasoning, false otherwise
   */
  async modelSupportsReasoning(modelName: string): Promise<boolean> {
    try {
      const models = await this.getOrLoadModels();
      const model = models.get(modelName);
      const caps = model?.capabilities as { reasoning?: boolean } | undefined;
      return caps?.reasoning === true;
    } catch {
      return false;
    }
  }

  /**
   * Resolve reasoning effort for a model intelligently
   *
   * Logic:
   * 1. If model doesn't support reasoning → return undefined
   * 2. If explicit value provided → use it (respects user/frontend choice)
   * 3. If no explicit value → return UseCase-specific default from config
   *
   * This ensures:
   * - User-selected values are always respected
   * - Models that support reasoning get the UseCase-specific default
   * - Models without reasoning support don't get unnecessary params
   * - Missing UseCase config is caught early (fail fast)
   *
   * @param modelName - Model name to check reasoning support
   * @param explicitValue - Value explicitly passed from request (can be undefined)
   * @param useCase - UseCase identifier for looking up default (REQUIRED)
   * @returns ReasoningEffort to use, or undefined if model doesn't support it
   * @throws Error if useCase has no defaultReasoningEffort configured
   */
  /**
   * Resolve temperature preset to a float value for a specific model
   *
   * Uses the model's capabilities.temperature.presets to convert the preset name
   * to the actual float value. Falls back to DEFAULT_TEMPERATURE_PRESETS_CONFIG
   * if the model doesn't have custom preset values defined.
   *
   * @param modelName - Model name (e.g., 'gemini-3-flash-preview')
   * @param preset - Temperature preset ('balanced', 'creative', 'wild')
   * @returns Float temperature value for the LLM call
   *
   * @example
   * ```typescript
   * const temperature = await service.resolveTemperature('gemini-3-flash', 'creative');
   * // Returns 1.0 (or model-specific value from DB)
   * ```
   */
  async resolveTemperature(
    modelName: string,
    preset: TemperaturePreset = 'balanced'
  ): Promise<number> {
    try {
      const models = await this.getOrLoadModels();
      const model = models.get(modelName);

      // Try to get model-specific presets from capabilities
      const llmCaps = model?.capabilities as LLMCapabilities | undefined;
      const presets = llmCaps?.temperature?.presets || DEFAULT_TEMPERATURE_PRESETS_CONFIG;

      return presets[preset];
    } catch (error) {
      // Fallback to default presets if anything goes wrong
      logger.warn('Failed to resolve temperature, using default', {
        context: 'ModelConfigService',
        metadata: { modelName, preset, error: String(error) }
      });
      return DEFAULT_TEMPERATURE_PRESETS_CONFIG[preset];
    }
  }

  /**
   * Get TTS pricing for a specific model
   * Returns pricing from capabilities.pricing for TTS models
   *
   * @param modelName - TTS model name (e.g., 'google/google-tts')
   * @returns TTSPricing with perCharacter rate
   * @throws Error if model not found
   */
  async getTTSPricing(modelName: string): Promise<TTSPricing> {
    const models = await this.getOrLoadModels();
    const model = models.get(modelName);

    if (!model) {
      logger.warn('TTS model not found, using fallback pricing', {
        context: 'ModelConfigService',
        metadata: { modelName }
      });
      // Fallback to default TTS pricing ($0.015 per 1000 chars = $0.000015 per char)
      return { perCharacter: 0.000015 };
    }

    if (model.modelType !== 'tts') {
      logger.warn('Model is not TTS type, using fallback pricing', {
        context: 'ModelConfigService',
        metadata: { modelName, actualType: model.modelType }
      });
      return { perCharacter: 0.000015 };
    }

    const ttsCaps = model.capabilities as TTSCapabilities;
    if (!ttsCaps.pricing || (!ttsCaps.pricing.perCharacter && !ttsCaps.pricing.perMinute)) {
      logger.warn('TTS model has no pricing configured, using fallback', {
        context: 'ModelConfigService',
        metadata: { modelName }
      });
      return { perCharacter: 0.000015 };
    }

    return ttsCaps.pricing;
  }

  /**
   * Calculate TTS cost in dollars
   *
   * @param modelName - TTS model name
   * @param characterCount - Number of characters to synthesize
   * @returns Cost in dollars
   */
  async calculateTTSCost(modelName: string, characterCount: number): Promise<number> {
    const pricing = await this.getTTSPricing(modelName);

    if (pricing.perCharacter) {
      return characterCount * pricing.perCharacter;
    }

    // Fallback if only perMinute is defined (estimate ~150 chars/second = 9000 chars/minute)
    if (pricing.perMinute) {
      const estimatedMinutes = characterCount / 9000;
      return estimatedMinutes * pricing.perMinute;
    }

    // Ultimate fallback
    return characterCount * 0.000015;
  }

  /**
   * Refresh cache (force reload from database)
   */
  async refreshCache(): Promise<void> {
    logger.info('Refreshing model configuration cache', {
      context: 'ModelConfigService'
    });
    this.cache = null;
    await this.getOrLoadModels();
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): {
    isCached: boolean;
    cacheAge: number | null;
    ttl: number;
    modelCount: number | null;
  } {
    return {
      isCached: this.isCacheValid(),
      cacheAge: this.cache ? Date.now() - this.cache.loadedAt : null,
      ttl: this.cacheTtlMs,
      modelCount: this.cache ? this.cache.models.size : null
    };
  }
}

/**
 * Singleton instance of ModelConfigService
 * Initialize with Supabase client
 */
let modelConfigServiceInstance: ModelConfigService | null = null;

export function initializeModelConfigService(supabase: SupabaseClient): ModelConfigService {
  if (!modelConfigServiceInstance) {
    modelConfigServiceInstance = new ModelConfigService(supabase);
  }
  return modelConfigServiceInstance;
}

export function getModelConfigService(): ModelConfigService {
  if (!modelConfigServiceInstance) {
    throw new Error('ModelConfigService not initialized. Call initializeModelConfigService first.');
  }
  return modelConfigServiceInstance;
}
