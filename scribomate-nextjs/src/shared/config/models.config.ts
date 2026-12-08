/**
 * Backend Model Configuration
 * Defines static model configurations for llm-middleware.
 * Note: Most models are dynamically resolved from the database.
 */
import type {
  LLMModelConfig,
  ValidatedLLMModelConfig,
  ModelsConfigMap
} from '@loonylabs/llm-middleware';

// Re-export library types for convenience
export type { LLMModelConfig, ValidatedLLMModelConfig, ModelsConfigMap };

/**
 * Static model configurations (fallback only)
 * Production uses dynamic model resolution from model_costs database
 */
export const MODELS: ModelsConfigMap = {
  'VERTEX_DEFAULT': {
    // Static fallback only (production resolves models dynamically from cfg_models).
    // Points at an active, EU-resident model — never the admin-only preview.
    name: 'gemini-3.1-flash-lite',
    baseUrl: '',
    bearerToken: process.env.GOOGLE_CLOUD_API_KEY,
    temperature: 0.7,
    description: 'Default model via Vertex AI'
  },
  'GEMINI': {
    name: 'gemini-3.1-flash-lite',
    baseUrl: '',
    bearerToken: process.env.GEMINI_API_KEY,
    temperature: 0.7,
    description: 'Google Gemini for fast generation'
  }
};

export type ModelConfigKey = keyof typeof MODELS;

/**
 * Get a model config by key
 */
export function getModelConfig(key: ModelConfigKey): ValidatedLLMModelConfig {
  const config = MODELS[key];

  if (!config.name) {
    throw new Error(
      `Model name for ${key} is not configured. ` +
      `Please check your models.config.ts configuration.`
    );
  }

  return config as ValidatedLLMModelConfig;
}

/**
 * Get all available model keys
 */
export function getAvailableModelKeys(): ModelConfigKey[] {
  return Object.keys(MODELS) as ModelConfigKey[];
}
